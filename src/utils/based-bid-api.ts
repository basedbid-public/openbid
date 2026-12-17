import { ApiType } from '@enums';
import {
  getSolanaApiFailureHint,
  getSolanaEnvironmentHint,
  printNextSteps,
} from './next-steps';

export class BasedBidApi {
  /** Every based.bid API request needs a key, on the default board too. */
  static requireApiKey() {
    const apiKey = process.env.BASEDBID_API_KEY;
    if (!apiKey) {
      printNextSteps('What To Try Next', [
        'Create a free API key at https://www.based.bid/openbid?mode=keys.',
        'Add BASEDBID_API_KEY=<key> to .env.',
        'Then rerun the same command.',
      ]);
      throw new Error('BASEDBID_API_KEY must be defined');
    }
    return apiKey;
  }

  static sdkApiUrl(isSandboxMode: boolean) {
    return isSandboxMode
      ? 'https://test.based.bid/api'
      : `https://based.bid/api`;
  }

  static platformApiUrl(isSandboxMode: boolean) {
    return isSandboxMode
      ? 'https://test.based.bid/api'
      : `https://www.based.bid/api`;
  }

  static siteUrl(isSandboxMode: boolean) {
    return isSandboxMode ? 'https://test.based.bid' : 'https://www.based.bid';
  }

  static rpcApiUrl = 'https://cdn.based.bid/api/rpc';

  static paymasterApiUrl = 'https://cdn.based.bid/api/paymaster';

  static evmRpcUrl(chainId: number) {
    switch (chainId) {
      case 4663:
        return 'https://rpc.mainnet.chain.robinhood.com';
      case 5042:
        return 'https://rpc.mainnet.arc.io';
      default:
        return `${this.rpcApiUrl}/evm?chainId=${chainId}`;
    }
  }

  static solanaRpcUrl(chainId: number) {
    const cluster = chainId === 501 ? 'mainnet' : 'devnet';
    return `${this.rpcApiUrl}/solana/${cluster}`;
  }

  static async post(
    url: string,
    body: string | FormData,
    headers: Record<string, string> = {},
  ) {
    const apiKey = this.requireApiKey();

    // Account keys are limited to 1 req/s, and the preceding IPFS upload can
    // consume that slot - retry briefly on 429 instead of failing.
    const RETRY_DELAYS_MS = [1500, 3000];
    let response!: Response;
    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
      response = await fetch(url, {
        method: 'POST',
        headers: { ...headers, 'x-api-key': apiKey },
        body,
      });
      if (response.status !== 429 || attempt === RETRY_DELAYS_MS.length) {
        break;
      }
      console.log(
        `Rate limited by basedbid API (429), retrying in ${RETRY_DELAYS_MS[attempt] / 1000}s...`,
      );
      await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt]));
    }
    return response;
  }

  static async invokeApi<T>(
    apiType: ApiType,
    path: string,
    payload: object,
    errorMessage: string,
    isSandboxMode: boolean,
  ) {
    const apiUrl =
      apiType === ApiType.SDK
        ? this.sdkApiUrl(isSandboxMode)
        : this.platformApiUrl(isSandboxMode);
    const endpoint = `${apiUrl}/${path}`;

    const response = await this.post(endpoint, JSON.stringify(payload), {
      'Content-Type': 'application/json',
    });

    if (!response.ok) {
      const errorBody = await response.text();
      const normalizedError = errorBody.toLowerCase();

      if (normalizedError.includes('insufficient lamports')) {
        console.error('\nERROR: Insufficient balance on wallet.');
        printNextSteps('What To Try Next', getSolanaEnvironmentHint());
        throw new Error('Insufficient balance on wallet');
      }

      console.error(`basedbid API request failed: ${endpoint}`);
      console.error(errorBody);
      printNextSteps('What To Try Next', getSolanaApiFailureHint(errorBody));

      throw new Error(
        `basedbid API Error: ${response.status} ${response.statusText}: ${errorBody}`,
      );
    }

    const json = (await response.json()) as T;

    if (!json) {
      throw new Error(`basedbid API Error: ${errorMessage ?? 'Unknown error'}`);
    }

    return json;
  }
}
