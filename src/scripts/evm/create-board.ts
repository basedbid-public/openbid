import { CHAIN_NAME_CONFIG } from '@constants';
import { ApiType } from '@enums';
import {
  EvmCallsApiResponse,
  OpenbidRunOptions,
  resolveRunMode,
} from '@interfaces';
import {
  createEvmBoardApiSchema,
  createEvmBoardSchema,
  CreateEvmBoardSdk,
} from '@schema';
import {
  BasedBidApi,
  EvmValidator,
  initEvmClients,
  IpfsUpload,
  LogHelper,
  SeedGenerator,
  sendEvmCalls,
} from '@utils';
import 'dotenv/config';

export const createEvmBoard = async (
  args: CreateEvmBoardSdk,
  options?: OpenbidRunOptions,
) => {
  const { printPayload, dryRun, validate } = resolveRunMode(options);

  if (printPayload) {
    LogHelper.printSectionWithSeparator('- - - Creating Board on EVM - - -');
  }

  const { data, env } = EvmValidator.validate<CreateEvmBoardSdk>(
    createEvmBoardSchema,
    args,
    options,
  );

  if (validate) {
    console.log('Validation passed');
    return;
  }

  let logoUrl = 'https://ipfs.based.bid/ipfs/null';
  if (dryRun) {
    console.log('Skipping logo upload (dry-run mode)');
    console.log('Logo path:', data.logo);
  } else {
    logoUrl = await IpfsUpload.uploadImage(data.logo, data.isSandboxMode);
  }

  let bannerUrl = 'https://ipfs.based.bid/ipfs/null';
  if (dryRun) {
    console.log('Skipping banner upload (dry-run mode)');
    console.log('Banner path:', data.banner);
  } else {
    bannerUrl = await IpfsUpload.uploadImage(data.banner, data.isSandboxMode);
  }

  const metadata = {
    title: data.title,
    logo: logoUrl,
    banner: bannerUrl,
    description: data.description,
    website: data.website,
    telegram: data.telegram,
    twitter: data.twitter,
    gitbook: data.gitbook,
    tiktok: data.tiktok,
    youtube: data.youtube,
    isAllowed: data.isAllowed,
    apiPackageIndex: data.apiPackageIndex,
    privacyMode: data.privacyMode,
    isPublicBoard: data.isPublicBoard,
    allowRequests: data.allowRequests,
    flashLaunchFeePer: data.flashLaunchFeePer,
    fees: data.fees,
  };

  let metadataUrl = 'https://ipfs.based.bid/ipfs/null';
  if (dryRun) {
    console.log('Skipping IPFS metadata upload (dry-run mode)');
    console.log('Metadata to upload:', JSON.stringify(metadata, null, 2));
  } else {
    metadataUrl = await IpfsUpload.uploadMetadata(metadata, data.isSandboxMode);
  }

  const clients = initEvmClients(data.chainId, env.PRIVATE_KEY);

  const boardId = SeedGenerator.boardSeedFromTitle(data.title);
  const apiPayloadResult = createEvmBoardApiSchema.safeParse({
    account: clients.account.address,
    chainId: data.chainId,
    boardId,
    metaUri: metadataUrl,
    plan: data.apiPackageIndex,
    visibility:
      data.privacyMode === 'limited_visibility' ? 'limited' : data.privacyMode,
    flashLaunchFeePer: data.flashLaunchFeePer,
    fees: data.fees,
  });

  if (!apiPayloadResult.success) {
    throw new Error(
      'Invalid EVM create-board API payload: ' + apiPayloadResult.error.message,
    );
  }

  const apiPayload = apiPayloadResult.data;

  if (printPayload) {
    LogHelper.printApiPayload('board', apiPayload);
  }

  if (dryRun) {
    LogHelper.printDryRunSummary('board', apiPayload);
    return { dryRun: true, payload: apiPayload };
  }

  const json = await BasedBidApi.invokeApi<EvmCallsApiResponse>(
    ApiType.SDK,
    'board',
    {
      data: apiPayload,
    },
    'Failed to create board on EVM',
    args.isSandboxMode,
  );

  const receipts = await sendEvmCalls(clients, json.calls);
  if (!receipts) {
    return;
  }
  const result = receipts.board;

  LogHelper.printResult({
    ok: true,
    network: CHAIN_NAME_CONFIG[data.chainId],
    boardId,
    signature: result.transactionHash,
    metadataUrl,
    basedBidUrl: `${BasedBidApi.siteUrl(args.isSandboxMode)}/b/${boardId}`,
  });

  return result;
};
