// Ready lists offered in the pickers. Any other symbol can still be typed.
import { CODES as GOLD } from '../sources/vangtoday.js';
import { GOODS } from '../sources/worldbank.js';
const words = (s) => s.split(' ');

export const NAMES = {
  us: {
    NVDA: 'Nvidia', AAPL: 'Apple', MSFT: 'Microsoft', GOOGL: 'Alphabet', AMZN: 'Amazon', META: 'Meta', AVGO: 'Broadcom',
    TSLA: 'Tesla', 'BRK-B': 'Berkshire Hathaway', LLY: 'Eli Lilly', JPM: 'JPMorgan Chase', WMT: 'Walmart', V: 'Visa',
    ORCL: 'Oracle', MA: 'Mastercard', XOM: 'ExxonMobil', JNJ: 'Johnson & Johnson', NFLX: 'Netflix', COST: 'Costco',
    HD: 'Home Depot', AMD: 'AMD', KO: 'Coca-Cola', PEP: 'PepsiCo', DIS: 'Disney', INTC: 'Intel',
  },
  crypto: {
    BTC: 'Bitcoin', ETH: 'Ethereum', XRP: 'XRP', BNB: 'BNB', SOL: 'Solana', DOGE: 'Dogecoin', ADA: 'Cardano', TRX: 'TRON',
    LINK: 'Chainlink', AVAX: 'Avalanche', BCH: 'Bitcoin Cash', LTC: 'Litecoin', DOT: 'Polkadot', SHIB: 'Shiba Inu',
  },
};

// Vietnam: HOSE by market value, 2026-12-24.
export const LARGEST = {
  vn: words('VIC VHM VCB CTG TCB VPB BID VPL GAS MBB'),
  us: Object.keys(NAMES.us).slice(0, 10),
  crypto: words('BTC ETH XRP BNB SOL DOGE ADA TRX LINK AVAX'),
  fx: [...GOLD, ...words('USD XAU EUR JPY KRW CNY THB GBP AUD SGD')],
  commodity: Object.keys(GOODS).slice(0, 10),
};

export const POPULAR = {
  vn: [...LARGEST.vn, ...words('HPG FPT MCH HDB STB LPB ACB MSN MWG VNM GVR SSI VJC SAB BSR SHB VIB VRE PLX SHS PVS VGI ACV DGC VND REE PNJ KDH NLG DCM')],
  us: Object.keys(NAMES.us),
  crypto: Object.keys(NAMES.crypto),
  fx: [...LARGEST.fx, ...words('TWD HKD CHF CAD XAG')],
  commodity: Object.keys(GOODS),
};
