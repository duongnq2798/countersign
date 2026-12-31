// A real account on X Layer that turned its ordinary key off, and a genuine signature it had made with that key: the EIP-7702 authorization
// in the very transaction that switched it over. Laid out as X Layer's ecrecover reads it: hash, v, r, s. test/upgraded-owner.mjs reads both from the chain.
export const OLD_KEY = {
  account: '0xF9056E93750238c01d7E4014A76ae72cAd2b1656',
  tx: '0x89a3b71b6315754f988768dabcc301427b90bcb1f4c8eb09e72198cbf06bc68c',
  data: '0x0370100893d336f06593f6ea195c8b2aa37463b425ce394db6fe950e44f3decf000000000000000000000000000000000000000000000000000000000000001b0555760b45fc5ef57c32106ec2bdc6aa06190875a666888bada54b7cc51d184f6f2d50e37d4e823bd8349204ad46b8791c9091b6337944d2230538d1d30afdbe',
};
