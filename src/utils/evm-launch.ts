import { ARC_CHAIN_ID } from '@constants';
import { ApiType, RewardTokenType } from '@enums';
import {
  EvmCall,
  EvmCallsApiResponse,
  HookWhitelistApiResponse,
} from '@interfaces';
import {
  CreateFlashTokenEvmSdk,
  CreateLbpEvmSdk,
  resolveRwaConfigForApi,
  RWA_DEFAULT_REWARD_ASSET_ADDRESS,
} from '@schema';
import type { TransactionReceipt } from 'viem';
import { BasedBidApi } from './based-bid-api';
import { initEvmClients } from './init-evm-rpc';
import { askConfirmation, formatEther } from './send-transaction';

type EvmClients = Pick<
  ReturnType<typeof initEvmClients>,
  'publicClient' | 'walletClient' | 'account'
>;

type LaunchFees = Pick<CreateLbpEvmSdk, 'rwa' | 'chainId'> & {
  v4?:
    | CreateLbpEvmSdk['fees']['v4']
    | NonNullable<CreateFlashTokenEvmSdk['fees']>['v4'];
};

/** Map the SDK's Fee Builder input to the field names the launch endpoints read. */
export const buildEvmFeeFields = ({ chainId, v4, rwa }: LaunchFees) => {
  if (!v4) {
    return { v4: undefined, rwa: rwa && resolveRwaConfigForApi(rwa) };
  }

  const { reward, customWallets, buyLimits, ...rest } = v4;
  const rewardsPct = v4.rewardsPct ?? reward?.amount ?? 0;

  const nativeReward =
    chainId === ARC_CHAIN_ID ? RewardTokenType.USDC : RewardTokenType.ETH;

  // Holder rewards need a basket; `reward.token` alone is not read by the API.
  if (rewardsPct > 0 && !rwa && reward?.token !== nativeReward) {
    throw new Error(
      'Holder rewards in a token other than the native coin need rwa.rewardAssets',
    );
  }

  return {
    v4: {
      ...rest,
      // Raise-token amount: USDC on Arc.
      feeThreshold: v4.feeThreshold ?? (chainId === ARC_CHAIN_ID ? 10 : 0.1),
      rewardsPct,
      walletThreshold:
        v4.walletThreshold ?? reward?.minTokenBalanceForDividends,
      // The API drops rows without `pct`, and keys customWalletRewards by `id`.
      customWallets: customWallets.map(({ name, address, percent }) => ({
        id: rwa?.customWalletRewards?.[address] ? address : name,
        name,
        address,
        pct: percent,
      })),
      ...(buyLimits && {
        buyLimits: buyLimits.isHookWhitelist
          ? {
              protectPeriod: buyLimits.protectPeriod,
              maxBuyPerOrigin: buyLimits.maxBuyPerOrigin,
              isHookWhitelist: true,
              whitelistWallets: buyLimits.whitelistWallets,
              maxBuyAmountPerWhitelistedUser: buyLimits.maxBuyForWhitelisted,
            }
          : buyLimits,
      }),
    },
    rwa: rwa
      ? resolveRwaConfigForApi(rwa)
      : rewardsPct > 0
        ? {
            basketMode: 'rotate' as const,
            rewardAssets: [{ address: RWA_DEFAULT_REWARD_ASSET_ADDRESS }],
          }
        : undefined,
  };
};

/**
 * Send `calls[]` in order, asking before each one. Returns the receipts by call
 * key, or null when the user declines. `onBroadcast` runs right before a call
 * leaves this machine: after that point it may land even if this throws.
 */
export const sendEvmCalls = async (
  { publicClient, walletClient, account }: EvmClients,
  calls: EvmCall[],
  onBroadcast?: (key: string) => void,
): Promise<Record<string, TransactionReceipt> | null> => {
  const receipts: Record<string, TransactionReceipt> = {};
  const symbol = publicClient.chain?.nativeCurrency.symbol;

  for (const [index, { key, to, data, value: rawValue }] of calls.entries()) {
    const value = BigInt(rawValue);
    // Estimated one at a time: a launch only simulates once its approve has landed.
    const [gas, gasPrice] = await Promise.all([
      publicClient.estimateGas({ account, to, data, value }),
      publicClient.getGasPrice(),
    ]);

    console.log(`\nTransaction ${index + 1} of ${calls.length}: ${key}`);
    console.log('----------------------------------------');
    console.log(`  To:         ${to}`);
    console.log(`  Value:      ${formatEther(value, symbol)}`);
    console.log(`  Gas cost:   ${formatEther(gas * gasPrice, symbol)}`);
    console.log(
      `  TOTAL:      ${formatEther(value + gas * gasPrice, symbol)}\n`,
    );

    if (
      process.env.SKIP_TX_CONFIRMATION !== 'true' &&
      !(await askConfirmation('Do you want to proceed? (y/n): '))
    ) {
      console.log('Transaction cancelled by user.');
      return null;
    }

    onBroadcast?.(key);
    const hash = await walletClient.sendTransaction({
      account,
      chain: walletClient.chain,
      to,
      data,
      value,
      gas,
    });
    console.log('Transaction sent! Hash:', hash);

    const receipt = await publicClient.waitForTransactionReceipt({
      hash,
      timeout: 120_000,
    });
    if (receipt.status === 'reverted') {
      throw new Error(`Transaction ${hash} (${key}) reverted`);
    }
    receipts[key] = receipt;
  }

  return receipts;
};

/**
 * Send a launch and settle the token address reserved for it. The address is
 * released only while the launch was never broadcast.
 */
export const sendEvmLaunch = async (
  clients: EvmClients,
  json: EvmCallsApiResponse,
  isSandboxMode: boolean,
): Promise<TransactionReceipt | null> => {
  const { calls, vanityLease, followUp, warnings } = json;
  warnings?.forEach((warning) => console.warn(`API warning: ${warning}`));

  const afterLaunch = calls.findIndex(({ key }) => key === 'launch') + 1;
  if (afterLaunch === 0) {
    throw new Error('basedbid API Error: the response has no launch call');
  }

  let launchBroadcast = false;
  let receipts: Record<string, TransactionReceipt> | null;
  try {
    receipts = await sendEvmCalls(
      clients,
      calls.slice(0, afterLaunch),
      (key) => {
        if (key !== 'launch') {
          return;
        }
        if (vanityLease && Date.now() >= Date.parse(vanityLease.expiresAt)) {
          throw new Error(
            'The reserved token address expired. Rerun the same command.',
          );
        }
        launchBroadcast = true;
      },
    );
  } catch (error) {
    if (launchBroadcast) {
      console.error(
        'WARNING: the launch may have been sent. Check your wallet on the block explorer before you relaunch.',
      );
    }
    throw error;
  } finally {
    if (!launchBroadcast && vanityLease) {
      await settle('release-vanity', { vanityLease }, isSandboxMode);
    }
  }

  const receipt = receipts?.launch;
  if (!receipt) {
    return null;
  }

  if (vanityLease) {
    await settle(
      'confirm-launch',
      { vanityLease, txHash: receipt.transactionHash },
      isSandboxMode,
    );
  }

  // The token is live: failing from here on would invite a second launch.
  try {
    const remaining = calls.slice(afterLaunch);
    if (followUp?.whitelist) {
      const whitelist = await BasedBidApi.invokeApi<HookWhitelistApiResponse>(
        ApiType.SDK,
        'hook-whitelist',
        followUp.whitelist.body,
        'Failed to build the launch whitelist',
        isSandboxMode,
      );
      remaining.push({
        key: 'whitelist',
        to: whitelist.to,
        data: whitelist.calldata,
        value: whitelist.value,
      });
    }
    if (!(await sendEvmCalls(clients, remaining))) {
      console.warn('The token launched without its whitelist.');
    }
  } catch (error) {
    console.error(
      'WARNING: the token launched, but its whitelist was not set. Do NOT relaunch.',
      error,
    );
  }

  return receipt;
};

/** Best effort: an unsettled lease expires by itself. */
const settle = async (path: string, body: object, isSandboxMode: boolean) => {
  try {
    await BasedBidApi.invokeApi(ApiType.SDK, path, body, '', isSandboxMode);
  } catch {
    console.warn(`Could not settle the reserved token address (${path}).`);
  }
};
