# EXCHANGE-X C++20 Matching Engine

This directory contains the reference C++20 price-time-priority (FIFO) continuous double auction matching engine (`matching_engine.cpp`).

In the hosted web runtime, `src/engine/matchingEngine.ts` implements the identical deterministic matching semantics directly inside the Node.js/Express WebSocket server (`server.ts`) so that every order submission, partial fill, cancellation, dataset replay, and market-making cycle runs live with zero external binary dependencies.

## Compiling the C++ Engine

```bash
g++ -O3 -std=c++20 -Wall -Wextra matching_engine.cpp -o exchangex_engine
./exchangex_engine
```

## Integration Pattern

To swap the in-process TypeScript engine with the compiled C++ binary behind a FastAPI or Express bridge:
1. Run `exchangex_engine` as a local IPC/stdio or TCP microservice accepting newline-delimited JSON commands (`submit`, `cancel`, `snapshot`).
2. Route `POST /api/orders` and `DELETE /api/orders/:orderId` in `server.ts` (or a FastAPI gateway) to the C++ service.
3. Broadcast returned execution events and deltas over the `/ws` WebSocket channel.
