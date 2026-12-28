// Reference codes for looking goods up elsewhere: [MXV, international exchange]. A code names a
// futures contract family, not the World Bank average shown here. MXV roots as listed on
// trading.hct.vn on 2026-12-28; goods it did not list have none.
export const GOOD_CODES = {
  COFFEE_ROBUSTA: ['LRC', 'RC'],
  COFFEE_ARABICA: ['KCE', 'KC'],
  OIL_BRENT: [null, 'BRN'],
  OIL_WTI: [null, 'CL'],
  COPPER: ['CPE', 'HG'],
  SOYBEANS: ['ZSE', 'ZS'],
  RUBBER: ['ZFT', 'TF'],
  MAIZE: ['ZCE', 'ZC'],
  SUGAR: ['SBE', 'SB'],
  WHEAT: ['KWE', 'KE'],
  COCOA: ['CCE', 'CC'],
  COTTON: ['CTE', 'CT'],
  PALM_OIL: ['MPO', 'FCPO'],
  SOYBEAN_OIL: ['ZLE', 'ZL'],
  SOYBEAN_MEAL: ['ZME', 'ZM'],
  GAS_US: [null, 'NG'],
  ALUMINUM: ['ALI', 'ALI'],
  IRON_ORE: ['FEF', 'FEF'],
  PLATINUM: ['PLE', 'PL'],
};

export const CODE_SETS = ['mxv', 'intl'];
export const referenceCode = (good, set) => GOOD_CODES[good]?.[CODE_SETS.indexOf(set)] ?? null;
