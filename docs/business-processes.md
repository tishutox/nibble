# Business processes

## Voluntary goods receipt

```mermaid
flowchart TD
  A[Member selects existing product] --> B[Enter package count and date]
  B --> C[receive_stock RPC]
  C --> D{Active community member?}
  D -- no --> E[Reject]
  D -- yes --> F[Lock and validate product]
  F --> G[Create contribution + sealed batch]
  G --> H[Append GOODS_RECEIPT movement]
  H --> I[Commit and refresh inventory]
```

## Opening and partial consumption

```mermaid
flowchart TD
  A[Choose product / opened package] --> B{Open package exists?}
  B -- yes --> C[Prefer FEFO / oldest open package]
  B -- no --> D[Open sealed package]
  D --> E[Lock FEFO batch and decrement one sealed package]
  E --> F[Create opened package at capacity]
  C --> G[Submit quantity and expected package version]
  F --> G
  G --> H[consume_package RPC locks package]
  H --> I{Membership, state, version and quantity valid?}
  I -- no --> J[Reject with domain error]
  I -- yes --> K[Update remaining quantity and version]
  K --> L[Append PARTIAL_CONSUMPTION]
  L --> M[Mark CONSUMED at zero and commit]
```

Opening transfers contents from a sealed batch to a physical open-package record; it is not consumption. Percentage tracking submits a strictly lower remaining percentage, and the difference is recorded as consumption. Weight tracking uses grams. Demo-mode equivalents follow the same domain calculations but are not authoritative records.
