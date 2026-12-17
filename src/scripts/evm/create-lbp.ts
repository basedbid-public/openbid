import { CHAIN_NAME_CONFIG, CHAIN_SLUG_CONFIG } from '@constants';
import { ApiType } from '@enums';
import {
  EvmCallsApiResponse,
  OpenbidRunOptions,
  resolveRunMode,
} from '@interfaces';
import { CreateLbpEvmApi, CreateLbpEvmSdk, evmLbpCreateSchema } from '@schema';
import {
  BasedBidApi,
  buildEvmFeeFields,
  EvmValidator,
  getLaunchPackageIndex,
  initEvmClients,
  IpfsUpload,
  LogHelper,
  SeedGenerator,
  sendEvmLaunch,
} from '@utils';
import 'dotenv/config';

export const createEvmLbp = async (
  args: CreateLbpEvmSdk,
  options?: OpenbidRunOptions,
) => {
  const { printPayload, dryRun, validate } = resolveRunMode(options);

  if (printPayload) {
    LogHelper.printSectionWithSeparator('- - - Creating LBP on EVM - - -');
  }

  const { data, env } = EvmValidator.validate<CreateLbpEvmSdk>(
    evmLbpCreateSchema,
    args,
    options,
  );

  if (validate) {
    console.log('Validation passed');
    return;
  }

  const clients = initEvmClients(data.chainId, env.PRIVATE_KEY);

  const feeFields = buildEvmFeeFields({
    chainId: data.chainId,
    v4: data.fees.v4,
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
    board: data.token.boardTitle,
    twitter: data.token.metadata.twitter ?? '',
    telegram: data.token.metadata.telegram ?? '',
    website: data.token.metadata.website ?? '',
    discord: data.token.metadata.discord ?? '',
    description: data.token.metadata.description ?? '',
    whitelist: data.sale.whitelistedAddresses ?? [],
  };

  let metadataUrl = '';
  if (dryRun) {
    console.log('Skipping IPFS metadata upload (dry-run mode)');
    console.log('Metadata to upload:', JSON.stringify(metadata, null, 2));
  } else {
    metadataUrl = await IpfsUpload.uploadMetadata(metadata, data.isSandboxMode);
  }

  const apiPayload: CreateLbpEvmApi = {
    package: getLaunchPackageIndex(data.package),
    chainId: data.chainId,
    creatorAddress: clients.account.address,
    token: {
      name: data.token.name,
      symbol: data.token.symbol,
      totalSupply: data.token.totalSupply,
      initialBuyAmount: data.token.initialBuyAmount,
      metadataUrl,
    },
    sale: {
      ...(data.token.boardTitle && {
        boardId: SeedGenerator.boardSeedFromTitle(data.token.boardTitle),
      }),
      marketCap: data.token.marketCap,
      startTime: data.sale.startTime,
      ...(data.sale.maxAllocationPerUser > 0 && {
        maxAllocationPerUser:
          (data.token.totalSupply * data.sale.maxAllocationPerUser) / 100,
      }),
      ...(data.sale.maxAllocationPerWhitelistedUser > 0 && {
        maxAllocationPerWhitelistedUser:
          (data.token.totalSupply * data.sale.maxAllocationPerWhitelistedUser) /
          100,
      }),
      delayTradeTime: data.sale.delayTradeTime ?? 0,
      whitelistedAddresses: data.sale.whitelistedAddresses,
      ...(data.sale.softCap && { softCap: data.sale.softCap }),
    },
    dex: {
      version: data.dex.version,
      feeTier: data.dex.feeTier,
      ...(data.dex.baseToken && { baseToken: data.dex.baseToken }),
    },
    fees: {
      buyPoolCreator: data.fees.buyPoolCreator,
      sellPoolCreator: data.fees.sellPoolCreator,
      buyReferral: data.fees.buyReferral,
      graduation: data.fees.graduation,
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
    LogHelper.printApiPayload('create-lbp', apiPayload);
  }

  if (dryRun) {
    LogHelper.printDryRunSummary('create-lbp', apiPayload);
    return { dryRun: true, payload: apiPayload };
  }

  const json = await BasedBidApi.invokeApi<EvmCallsApiResponse>(
    ApiType.SDK,
    'create-lbp',
    {
      data: apiPayload,
    },
    'Failed to create LBP on EVM',
    args.isSandboxMode,
  );

  const result = await sendEvmLaunch(clients, json, args.isSandboxMode);
  if (!result) {
    return;
  }

  LogHelper.printResult({
    ok: true,
    network: CHAIN_NAME_CONFIG[data.chainId],
    mintAddress: json.tokenAddress,
    signature: result.transactionHash,
    metadataUrl,
    basedBidUrl: `${BasedBidApi.siteUrl(args.isSandboxMode)}/${CHAIN_SLUG_CONFIG[data.chainId]}/token/${json.tokenAddress}`,
  });

  return result;
};
