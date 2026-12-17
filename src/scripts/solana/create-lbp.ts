import 'dotenv/config';

import {
  SOLANA_BASE_TOKEN_PAIR,
  SOLANA_CHAIN_NAME_CONFIG,
  SOLANA_CHAIN_SLUG_CONFIG,
  SOLANA_DECIMALS,
} from '@constants';
import { ApiType, SolanaDexType } from '@enums';
import {
  CreateSolanaLbpApiResponse,
  OpenbidRunOptions,
  resolveRunMode,
  SolanaVanityUpdateData,
} from '@interfaces';
import {
  buildSolanaFeeDistributionFields,
  CreateSolanaLbpInput,
  createSolanaLbpInputSchema,
} from '@schema';
import {
  BasedBidApi,
  getLaunchPackageIndex,
  IpfsUpload,
  LogHelper,
  printNextSteps,
  retryAsync,
  SeedGenerator,
  SolanaValidator,
  SolanaWrapper,
} from '@utils';

export const createSolanaLbp = async (
  args: CreateSolanaLbpInput,
  options?: OpenbidRunOptions,
) => {
  let launchedToken: SolanaVanityUpdateData | null = null;

  const { printPayload, dryRun, validate } = resolveRunMode(options);

  if (printPayload) {
    LogHelper.printSectionWithSeparator('- - - Creating LBP on Solana - - -');
  }

  try {
    const { data, env } = SolanaValidator.validate<CreateSolanaLbpInput>(
      createSolanaLbpInputSchema,
      args,
      options,
    );

    if (validate) {
      console.log('Validation passed');
      return;
    }

    const solanaWrapper = new SolanaWrapper(env.SOLANA_PRIVATE_KEY);
    await solanaWrapper.init(data.chainId);

    const { token, board, dex, fees } = data;

    // Validate the full Fee Builder wire payload BEFORE any SOL is spent.
    // Previously it was only validated after the pool tx was signed and paid
    // for, and a fee failure then skipped confirm-launch entirely.
    const feeDistributionFields = fees?.feeDistribution
      ? buildSolanaFeeDistributionFields(fees)
      : null;

    let sale = data.sale;
    if (!sale) {
      sale = {
        marketCap: '9000',
        maxAllocationPerUser: '0',
        whitelistedAddresses: [],
      };
    }

    let logoUrl = 'https://ipfs.based.bid/ipfs/null';
    if (dryRun) {
      console.log('Skipping logo upload (dry-run mode)');
      console.log('Logo path:', data.token.metadata.logo);
    } else {
      logoUrl = await IpfsUpload.uploadImage(
        data.token.metadata.logo,
        data.isSandboxMode,
      );
    }

    const seed = SeedGenerator.generateNumericSeed(5);

    const metadata = {
      name: token.name,
      symbol: token.symbol,
      decimals: SOLANA_DECIMALS,
      totalSupply: token.totalSupply,
      logo: logoUrl,
      twitter: token.metadata.twitter ?? '',
      telegram: token.metadata.telegram ?? '',
      website: token.metadata.website ?? '',
      discord: token.metadata.discord ?? '',
      description: token.metadata.description,
      whitelist: sale.whitelistedAddresses,
      ...(board && { board }),
      seed,
    };

    let metadataUrl = 'https://ipfs.based.bid/ipfs/null';
    if (dryRun) {
      console.log('Skipping metadata upload (dry-run mode)');
      console.log('Seed:', seed);
      console.log('Metadata to upload:', JSON.stringify(metadata, null, 2));
    } else {
      metadataUrl = await IpfsUpload.uploadMetadata(
        metadata,
        data.isSandboxMode,
      );
    }

    const apiPayload = {
      chainId: args.chainId,
      signer: solanaWrapper.publicKey,
      data: {
        seed,
        advanced: true,
        package: getLaunchPackageIndex(data.package),
        baseTokenAddress: SOLANA_BASE_TOKEN_PAIR,
        baseTokenDecimals: SOLANA_DECIMALS,
        ...(sale.softCap && { hasSoftCap: true, hasEndTime: true }),
        ...(sale.whitelistedAddresses.length > 0 && { isWhitelist: true }),
        token: {
          name: token.name,
          symbol: token.symbol,
          totalSupply: token.totalSupply,
          decimals: SOLANA_DECIMALS,
          initialBuyAmount: token.initialBuyAmount,
          initialBuySupplyPercent: token.initialBuySupplyPercent,
          metadataUrl,
          raiseTokenDecimals: SOLANA_DECIMALS,
        },
        dex: {
          routerId: dex.version,
          ...(dex.version === SolanaDexType.METEORA && {
            meteoraFeeTierIndex: dex.feeTier,
          }),
          ...(dex.version === SolanaDexType.RAYDIUM && {
            raydiumFeeTierIndex: dex.feeTier,
          }),
        },
        sale: {
          marketCap: sale.marketCap,
          softCap: sale.softCap,
          endTime: sale.endTime,
          startTime: sale.startTime,
          maxAllocationPerUser: String(
            (Number(token.totalSupply) * Number(sale.maxAllocationPerUser)) /
              100,
          ),
          whitelistAddresses: sale.whitelistedAddresses,
          baseTokenForPair: SOLANA_BASE_TOKEN_PAIR,
          baseTokenDecimals: SOLANA_DECIMALS,
          referrer: sale.referrer,
        },
        // Custom board launches: the server validates the board exists and
        // derives the on-chain board seed from this field. Previously it was
        // only embedded in IPFS metadata, so the API silently launched on the
        // default board instead.
        ...(board && { board }),
      },
      ...(fees && {
        fees: {
          buyPoolCreator: fees.buyPoolCreator,
          sellPoolCreator: fees.sellPoolCreator,
          buyReferral: fees.buyReferral,
          graduation: fees.graduation,
        },
      }),
    };

    if (printPayload) {
      LogHelper.printApiPayload('sol/create-lbp', apiPayload);
    }

    if (dryRun) {
      LogHelper.printDryRunSummary('sol/create-lbp', apiPayload);
      return { dryRun: true, payload: apiPayload };
    }

    const json = await BasedBidApi.invokeApi<CreateSolanaLbpApiResponse>(
      ApiType.SDK,
      'sol/create-lbp',
      apiPayload,
      'Failed to create LBP on Solana',
      args.isSandboxMode,
    );

    const { transaction, blockhash, lastValidBlockHeight, txCost } = json;

    console.log(
      `\nStep 2 of 3: Creating the token pool on ${SOLANA_CHAIN_NAME_CONFIG[args.chainId]}`,
    );
    console.log(
      'This creates the token mint and pool transaction for your launch.',
    );

    const signature = await solanaWrapper.sendTransaction(
      transaction,
      blockhash,
      lastValidBlockHeight,
      `${txCost?.totalRequired.sol} SOL`,
      [],
      {
        description: 'Create Solana Pool',
        skipConfirmation: args.isSandboxMode,
      },
    );

    launchedToken = {
      chainId: args.chainId,
      mintAddress: json.mintAddress,
      signature,
    };

    await solanaWrapper.awaitTxConfirmation(signature);

    console.log('\nStep 3 of 3: Registering the pool with basedbid');
    console.log('This makes the pool visible to basedbid services.');

    // Confirm the launch BEFORE applying Fee Builder settings: the pool already
    // exists on-chain at this point, and the previous order (fees first) meant a
    // fee-builder failure skipped confirm-launch and released the vanity address
    // of a live pool.
    await retryAsync(
      () =>
        BasedBidApi.invokeApi(
          ApiType.SDK,
          'sol/confirm-launch',
          {
            chainId: args.chainId,
            mintAddress: json.mintAddress,
            signature,
          },
          'Failed to confirm launch',
          args.isSandboxMode,
        ),
      { label: 'Launch confirmation', delaysMs: [3000, 10_000, 20_000] },
    );

    let feeDistributionApplied = false;
    if (feeDistributionFields) {
      // Fields were fully validated before launch; only chainId/address are added here.
      const feeDistributionPayload = {
        chainId: args.chainId,
        address: json.mintAddress,
        ...feeDistributionFields,
      };

      try {
        await retryAsync(
          () =>
            BasedBidApi.invokeApi(
              ApiType.PLATFORM,
              'token/fee-distribution',
              feeDistributionPayload,
              'Failed to set fee distribution on Solana',
              args.isSandboxMode,
            ),
          { label: 'Fee Builder setup' },
        );
        feeDistributionApplied = true;
      } catch (feeError) {
        // The pool is live and confirmed - a fee-builder failure must not fail
        // the launch; surface recovery steps instead.
        console.error(
          '\nWARNING: Pool launched, but applying Fee Builder settings failed after retries.',
        );
        console.error(
          feeError instanceof Error ? feeError.message : String(feeError),
        );
        printNextSteps('Recover Fee Builder Settings', [
          `Pool ${json.mintAddress} launched successfully - do NOT relaunch.`,
          'Re-apply the same fee settings from the token owner panel on based.bid.',
        ]);
      }
    }

    const result = {
      mintAddress: json.mintAddress,
      signature,
      metadataUrl,
      ...(feeDistributionFields && { feeDistributionApplied }),
    };

    LogHelper.printResult({
      ok: true,
      type: 'pool',
      network: SOLANA_CHAIN_NAME_CONFIG[args.chainId],
      mintAddress: result.mintAddress,
      signature: result.signature,
      metadataUrl: result.metadataUrl,
      basedBidUrl: `${BasedBidApi.siteUrl(args.isSandboxMode)}/${SOLANA_CHAIN_SLUG_CONFIG[args.chainId]}/token/${result.mintAddress}`,
    });

    return result;
  } catch (error) {
    LogHelper.printResult({
      ok: false,
      type: 'pool',
      stage: 'create-lbp',
      network: SOLANA_CHAIN_NAME_CONFIG[args.chainId],
      error,
      retryable: launchedToken === null,
      nextSteps:
        launchedToken !== null
          ? [
              `Transaction ${launchedToken.signature} was sent for token ${launchedToken.mintAddress}.`,
              'Check it on a Solana explorer. If it succeeded, do NOT relaunch.',
            ]
          : ['Check your configuration and try again'],
    });

    throw error;
  }
};
