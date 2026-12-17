import { ARC_CHAIN_ID } from '@constants';
import { EvmDexType } from '@enums';
import { z } from 'zod';

/** Launch settings Arc does not support, rejected before anything is uploaded. */
export const refineArcLaunch = (
  data: {
    chainId: number;
    dex: { version: EvmDexType };
    fees?: { v4?: { cooldownProtection?: object } };
  },
  ctx: z.RefinementCtx,
) => {
  if (data.chainId !== ARC_CHAIN_ID) {
    return;
  }
  if (data.dex.version !== EvmDexType.UNISWAP_V4) {
    ctx.addIssue({
      code: 'custom',
      message: 'Arc only supports uniswap_v4',
      path: ['dex', 'version'],
    });
  }
  if (data.fees?.v4?.cooldownProtection) {
    ctx.addIssue({
      code: 'custom',
      message: 'cooldownProtection is not available on Arc',
      path: ['fees', 'v4', 'cooldownProtection'],
    });
  }
};
