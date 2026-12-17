import 'dotenv/config';

import { CHAIN_NAME_CONFIG } from '@constants';
import { ApiType } from '@enums';
import {
  EvmCallsApiResponse,
  OpenbidRunOptions,
  resolveRunMode,
} from '@interfaces';
import {
  createEvmFlashTokenSchema,
  CreateFlashTokenEvmApi,
  CreateFlashTokenEvmSdk,
} from '@schema';
import {
  BasedBidApi,
  buildEvmFeeFields,
  EvmValidator,
  initEvmClients,
  IpfsUpload,
  LogHelper,
  SeedGenerator,
  sendEvmLaunch,
} from '@utils';

export const createEvmFlashToken = async (
  args: CreateFlashTokenEvmSdk,
  options?: OpenbidRunOptions,
) => {
  const { printPayload, dryRun, validate } = resolveRunMode(options);

  if (printPayload) {
    LogHelper.printSectionWithSeparator(
      '- - - Creating Flash Token on EVM - - -',
    );
  }

  const { data, env } = EvmValidator.validate<CreateFlashTokenEvmSdk>(
    createEvmFlashTokenSchema,
    args,
    options,
  );

  if (validate) {
    console.log('Validation passed');
    return;
  }

  const clients = initEvmClients(data.chainId, env.PRIVATE_KEY);

  // Before any upload: this rejects reward settings the API cannot pay out.
  const feeFields = buildEvmFeeFields({
    chainId: data.chainId,
    v4: data.fees?.v4,
    rwa: data.rwa,
  });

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

  const metadata = {
    name: data.token.name,
    symbol: data.token.symbol,
    decimals: 18,
    totalSupply: data.token.totalSupply,
    logo: logoUrl,
    board: data.boardTitle,
    twitter: data.token.metadata.twitter,
    telegram: data.token.metadata.telegram,
    website: data.token.metadata.website,
    discord: data.token.metadata.discord,
    description: data.token.metadata.description,
  };

  let metadataUrl = '';
  if (dryRun) {
    console.log('Skipping IPFS metadata upload (dry-run mode)');
    console.log('Metadata to upload:', JSON.stringify(metadata, null, 2));
  } else {
    metadataUrl = await IpfsUpload.uploadMetadata(metadata, data.isSandboxMode);
  }

  let sale = data.sale;
  if (!sale) {
    sale = {
      marketCap: 10_000,
      maxTxAmountPercent: 0.1,
      protectBlocks: 20,
    };
  }

  const apiPayload: CreateFlashTokenEvmApi = {
    chainId: data.chainId,
    creatorAddress: clients.account.address,
    ...(data.initialBuySupplyPercent > 0 && {
      initialAmountPercent: data.initialBuySupplyPercent,
    }),
    distributionWallets: data.distributionWallets,
    distributionAmounts: data.distributionAmounts,
    distributionAmountUnit: data.distributionAmountUnit,
    token: {
      name: data.token.name,
      symbol: data.token.symbol,
      totalSupply: data.token.totalSupply,
      initialBuyAmount: data.token.initialBuyAmount,
      metadataUrl,
    },
    sale: {
      ...(data.boardTitle && {
        boardId: SeedGenerator.boardSeedFromTitle(data.boardTitle),
      }),
      marketCap: sale.marketCap,
      maxWalletAmountPercent: sale.maxTxAmountPercent ?? 0.01,
      maxTxAmountPercent: sale.maxTxAmountPercent ?? 0.01,
      protectBlocks: sale.protectBlocks ?? 10,
    },
    dex: {
      version: data.dex.version,
      feeTier: data.dex.feeTier,
      ...(data.dex.baseToken && { baseToken: data.dex.baseToken }),
    },
    fees: {
      v4: feeFields.v4,
    },
    ...(data.cooldownSeconds !== undefined && {
      cooldownSeconds: data.cooldownSeconds,
    }),
    ...(data.hasCoolDownProtection !== undefined && {
      hasCoolDownProtection: data.hasCoolDownProtection,
    }),
    ...(data.hasStockProtection !== undefined && {
      hasStockProtection: data.hasStockProtection,
    }),
    ...(data.tradingStart !== undefined && {
      tradingStart: data.tradingStart,
    }),
    ...(data.tradingEnd !== undefined && { tradingEnd: data.tradingEnd }),
    ...(data.tokenOption && { tokenOption: data.tokenOption }),
    ...(feeFields.rwa && { rwa: feeFields.rwa }),
  };

  if (printPayload) {
    LogHelper.printApiPayload('create-flash', apiPayload);
  }

  if (dryRun) {
    LogHelper.printDryRunSummary('create-flash', apiPayload);
    return { dryRun: true, payload: apiPayload };
  }

  const json = await BasedBidApi.invokeApi<EvmCallsApiResponse>(
    ApiType.SDK,
    'create-flash',
    {
      data: apiPayload,
    },
    'Failed to create flash token on EVM',
    args.isSandboxMode,
  );

  const result = await sendEvmLaunch(clients, json, args.isSandboxMode);
  if (!result) {
    return;
  }

  LogHelper.printResult({
    ok: true,
    network: CHAIN_NAME_CONFIG[data.chainId],
    mintAddress: json.predictedTokenAddress,
    signature: result.transactionHash,
    metadataUrl,
  });

  return result;
};
