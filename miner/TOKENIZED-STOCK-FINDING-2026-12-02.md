# Tokenized-stock finding — 2026-12-02

> Status: **observed live, 2026-12-02 ~09:22 WAT**, against the public miner at
> `https://64-177-224-185.sslip.io`. Four curls, one per value, no miner
> change, no redeploy, no transaction. This note is the evidence Tasks 3–5
> of the Economic Object plan cite. The object is the **Economic Object** —
> the Evidence-Bounded Economic Object from the Noema repo.

## The four observed values (verbatim)

### 1. NVDAX — total supply

`POST /token-supply {"token":"0xc845b2894dBddd03858fd2D643B4eF725fE0849d","chain":"ethereum"}`

```json
{"total_supply":110303.610088,"token":"0xc845b2894dBddd03858fd2D643B4eF725fE0849d","chain":"ethereum","token_symbol":"NVDAX","source":"https://eth.blockscout.com/token/0xc845b2894dBddd03858fd2D643B4eF725fE0849d","observed_at":1796199736290,"live":true}
```

Matches the plan's expected value (110303.610088, NVDAX, `live: true`).

### 2. NVDAON — total supply

`POST /token-supply {"token":"0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE","chain":"ethereum"}`

```json
{"total_supply":131301.421295,"token":"0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE","chain":"ethereum","token_symbol":"NVDAON","source":"https://eth.blockscout.com/token/0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE","observed_at":1796199737111,"live":true}
```

Matches the plan's expected value (131301.421295, NVDAON, `live: true`).

### 3. NVDAON — holder count

`POST /token-holders {"token":"0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE","chain":"ethereum"}`

```json
{"token":"0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE","chain":"ethereum","holders_count":7665,"token_symbol":"NVDAON","source":"https://etherscan.io/token/0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE","observed_at":1796199738095,"live":true,"holders_count_etherscan":7665,"holders_count_blockscout":7650}
```

**Differs from the plan's expected value.** The plan expected
`holders_count` 7651. What the miner returned is `holders_count` **7665**
(Etherscan), with `holders_count_blockscout` **7650** alongside it. Two
things changed since the plan was written: the holder count moved (holders
change as people buy/sell — 7651 is stale within hours), and the miner now
reports both sources (Etherscan as the headline `holders_count`,
Blockscout as `holders_count_blockscout`) instead of a single Blockscout
figure. The two sources disagree by 15 here, so any object that cites a
holder count must name its source and `observed_at` — the number alone is
not a fact. The supply figures in §1–§2, by contrast, were identical to
the plan's values.

### 4. Bare `"NVDA"` — total supply

`POST /token-supply {"token":"NVDA"}`

```json
{"total_supply":21.861328,"token":"NVDA","chain":"ethereum","token_symbol":"NVDA","source":"https://eth.blockscout.com/token/0x62Ec03C917FaCE0E6841AFdAfC166bF571E55E4F","observed_at":1796199741493,"live":true}
```

Matches the plan's expected value: the bare symbol resolves to the
impostor token `0x62Ec03C917FaCE0E6841AFdAfC166bF571E55E4F` (supply
21.861328, `live: true`), not to NVDAON or NVDAX. Note the response
echoes the queried symbol (`"token":"NVDA"`, `"token_symbol":"NVDA"`);
the address of the token actually answered is visible only inside the
`source` URL. A consumer reading only `token_symbol` cannot tell an
impostor answer from a real one.

## The symbol-ambiguity hazard

A bare symbol is not an identifier: `"NVDA"` today silently returns the
numbers of an unrelated token with a total supply of 21.86 — a figure no
reasonable person would accept as NVIDIA — while the two real tokenized
NVIDIA products, NVDAON (Ondo, supply 131,301.42) and NVDAX (Backed,
supply 110,303.61), sit at different contract addresses with different
issuers, custodians, and redemption terms, and the miner answers each of
them correctly only when asked by address. The hazard is not that the
miner is wrong about any one token; it is that the lookup takes the first
search match for a symbol and presents it with the same shape, the same
`live: true` label, and the same confidence as an address lookup, so
nothing in the answer marks it as a guess.

Symbol alone does not identify an asset; the Economic Object must resolve by contract address and record ambiguity, not silently take the first search match.

## What this note does not claim

- The holder count (7665 / 7650) is a point-in-time observation, not a
  stable property of NVDAON; it will have moved by the time anyone reads
  this.
- No claim is made here about NVDAON/NVDAX backing, custody, or
  redemption terms — those come from issuer documentation, not from the
  miner, and belong in the object as SOURCED claims (Task 3), never as
  miner facts.
- The bare-`"NVDA"` behaviour is recorded as observed on the live miner
  on 2026-12-02; fixing it (returning 404 `ambiguous_symbol`) is Task 5
  and is blocked until activation settles.
