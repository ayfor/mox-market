// S2.13d1: the one-line comment above each reordered backdrop-filter pair,
// shared by glass-blur-build.test.ts and the two narrowed price-dock guards
// (S2.13d5) so a rewording changes one place. It states the mechanism
// measured in the S2.13 plan's AC-1 table: Lightning CSS merges the pair,
// the reverse order keeps only -webkit-, and this order keeps both only
// because Next's default targets include Safari 16.4.
export const GLASS_BLUR_ORDER_COMMENT =
  "/* -webkit- first: Lightning CSS merges the pair; with Next's Safari 16.4 target this order ships both forms, the reverse only -webkit- (S2.13d1). */";
