import { EvmChainId } from '@typedefs';
import { arc, base, bsc, Chain, mainnet, robinhood } from 'viem/chains';

export const ARC_CHAIN_ID = 5042;

export const CHAIN_CONFIG: Record<EvmChainId, Chain> = {
  8453: base,
  1: mainnet,
  56: bsc,
  4663: robinhood,
  5042: arc,
} as const;

export const CHAIN_NAME_CONFIG: Record<EvmChainId, string> = {
  8453: 'base',
  1: 'ethereum',
  56: 'bsc',
  4663: 'robinhood',
  5042: 'arc',
} as const;

export const CHAIN_SLUG_CONFIG: Record<EvmChainId, string> = {
  8453: 'base',
  1: 'eth',
  56: 'bsc',
  4663: 'robin',
  5042: 'arc',
} as const;
