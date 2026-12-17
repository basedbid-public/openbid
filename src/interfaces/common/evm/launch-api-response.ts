/** One ready-to-send transaction from a based.bid `calls[]` response. */
export interface EvmCall {
  key: string;
  to: `0x${string}`;
  data: `0x${string}`;
  /** msg.value in wei, as a string (parse with `BigInt`). */
  value: string;
}

/** Reservation of the token address a launch preview will deploy to. */
export interface VanityLease {
  id: string;
  chainId: number;
  addresses: string[];
  expiresAt: string;
}

/** Response of the EVM endpoints that return `calls[]` (create-flash, create-lbp, board). */
export interface EvmCallsApiResponse {
  ok: boolean;
  calls: EvmCall[];
  /** Token address of an LBP. */
  tokenAddress?: `0x${string}`;
  /** Token address of a flash token. */
  predictedTokenAddress?: `0x${string}`;
  vanityLease?: VanityLease;
  followUp?: {
    /** POST /api/hook-whitelist body, to send once the launch has confirmed. */
    whitelist?: { body: object };
  };
  warnings?: string[];
}

export interface HookWhitelistApiResponse {
  to: `0x${string}`;
  calldata: `0x${string}`;
  value: string;
}
