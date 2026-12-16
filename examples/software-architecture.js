/**
 * Example 1: Software Architecture Diagram (Illustrative Showcase)
 * Real-Time Payment Clearing & Fraud Detection Platform
 *
 * Synthetic, simplified topology showcase — not a real production architecture
 * or reference implementation.
 */
(function (root, factory) {
  const data = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = data;
  } else {
    root.PLA_EXAMPLES = root.PLA_EXAMPLES || [];
    root.PLA_EXAMPLES.push(data);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  return {
    id: 'software-architecture',
    showcase: true,
    domain: 'Software Architecture',
    title: 'Real-Time Payment & Fraud Clearing Platform',
    description:
      'Event-driven payment processing architecture with synchronous checkout/auth APIs, ML fraud scoring, transactional outbox stores, Kafka clearing bus, async settlement workers, token/risk caches, and DLQ compliance alerting.',
    nodes: [
      {
        id: 'merchant-client',
        text: '**Merchant Checkout**\nWeb · POS · Mobile SDK',
        role: 'entry',
        group: 'ingress',
        beforePosition: { x: 20, y: 270 },
      },
      {
        id: 'api-gateway',
        text: '**Payment API Gateway**\nTLS · Rate Limit · Idempotency',
        role: 'hub',
        group: 'ingress',
        priority: 2,
        beforePosition: { x: 220, y: 250 },
      },
      {
        id: 'auth-service',
        text: '**Card Auth Service**\n3DS · Hold · Capture',
        role: 'process',
        group: 'auth',
        priority: 1.5,
        beforePosition: { x: 470, y: 310 },
      },
      {
        id: 'fraud-service',
        text: '**Fraud Scoring API**\nVelocity · ML Risk Score',
        role: 'process',
        group: 'fraud',
        lanePreference: 'top',
        beforePosition: { x: 470, y: 40 },
      },
      {
        id: 'dispute-service',
        text: '**Refund & Dispute API**\nChargeback · Partial Refund',
        role: 'process',
        group: 'dispute',
        beforePosition: { x: 470, y: 495 },
      },
      {
        id: 'ledger-db',
        text: '**Double-Entry Ledger DB**\nPostgres · ACID + Outbox',
        role: 'process',
        group: 'auth',
        priority: 1.5,
        visual: { style: 'store', badge: 'DATA STORE' },
        beforePosition: { x: 740, y: 200 },
      },
      {
        id: 'risk-store',
        text: '**Risk Feature Store**\nDevice Graph · Velocity DB',
        role: 'process',
        group: 'fraud',
        lanePreference: 'top',
        visual: { style: 'store', badge: 'DATA STORE' },
        beforePosition: { x: 740, y: 55 },
      },
      {
        id: 'dispute-db',
        text: '**Dispute & Cases DB**\nEvidence · SLA Timers',
        role: 'process',
        group: 'dispute',
        visual: { style: 'store', badge: 'DATA STORE' },
        beforePosition: { x: 740, y: 480 },
      },
      {
        id: 'velocity-buffer',
        text: '**Velocity Counter Cache**\nRedis Sliding Window (10s)',
        role: 'auxiliary',
        group: 'dispute',
        visual: { badge: 'CACHE' },
        beforePosition: { x: 740, y: 345 },
      },
      {
        id: 'clearing-bus',
        text: '**Clearing Event Bus**\nOutbox Relay → Kafka',
        role: 'hub',
        group: 'core',
        priority: 2,
        beforePosition: { x: 1015, y: 170 },
      },
      {
        id: 'risk-aggregator',
        text: '**Risk Signal Flusher**\nBatch Aggregate → Risk DB',
        role: 'auxiliary',
        group: 'dispute',
        beforePosition: { x: 1015, y: 350 },
      },
      {
        id: 'token-cache',
        text: '**Card Token Vault Cache**\nPCI Vault · Edge Read (<5ms)',
        role: 'process',
        group: 'fraud',
        lanePreference: 'top',
        visual: { style: 'store', badge: 'CACHE' },
        beforePosition: { x: 1290, y: 195 },
      },
      {
        id: 'settlement-worker',
        text: '**Settlement Worker**\nBatch Netting · ISO-20022',
        role: 'process',
        group: 'auth',
        priority: 1.5,
        beforePosition: { x: 1015, y: 20 },
      },
      {
        id: 'reconcile-worker',
        text: '**Chargeback Reconciler**\nReverse Ledger · Clawback',
        role: 'process',
        group: 'dispute',
        beforePosition: { x: 1015, y: 505 },
      },
      {
        id: 'bank-rail',
        text: '**Card Network & Bank Rail**\nVisa · Mastercard · SEPA',
        role: 'sink',
        group: 'auth',
        priority: 1.5,
        beforePosition: { x: 1290, y: 30 },
      },
      {
        id: 'dlq-compliance',
        text: '**DLQ & Compliance Alerts**\nRetry · Sanctions · PagerDuty',
        role: 'sink',
        group: 'ops',
        lanePreference: 'bottom',
        beforePosition: { x: 1290, y: 390 },
      },
    ],
    edges: [
      // Checkout <-> Gateway (bidirectional; mixed OK/error response styled by host viewer)
      { id: 'e-checkout-gw', source: 'merchant-client', target: 'api-gateway', text: 'Submit payment', kind: 'primary' },
      { id: 'e-gw-checkout-resp', source: 'api-gateway', target: 'merchant-client', text: '202 OK / 4xx · 503', kind: 'response', visual: { style: 'mixed' } },

      // Gateway <-> Fraud (bidirectional)
      { id: 'e-gw-fraud', source: 'api-gateway', target: 'fraud-service', text: 'Score transaction', kind: 'primary' },
      { id: 'e-fraud-gw', source: 'fraud-service', target: 'api-gateway', text: '403 High-risk block', kind: 'error' },

      // Gateway <-> Auth (bidirectional; mixed receipt / propagated error)
      { id: 'e-gw-auth', source: 'api-gateway', target: 'auth-service', text: 'Authorize & capture', kind: 'primary' },
      { id: 'e-auth-gw', source: 'auth-service', target: 'api-gateway', text: '202 Receipt / 503 Retry', kind: 'response', visual: { style: 'mixed' } },

      // Gateway <-> Dispute (bidirectional; mixed case receipt / degraded error)
      { id: 'e-gw-dispute', source: 'api-gateway', target: 'dispute-service', text: 'Refund / chargeback', kind: 'primary' },
      { id: 'e-dispute-gw', source: 'dispute-service', target: 'api-gateway', text: '202 Case / 503 Degraded', kind: 'response', visual: { style: 'mixed' } },

      // Gateway long-span bypass read to Token Vault Cache
      { id: 'e-gw-token', source: 'api-gateway', target: 'token-cache', text: 'Lookup PCI card token', kind: 'bypass', corridor: 'top' },

      // Service -> DB primary writes (with synchronous Tx failure return)
      { id: 'e-fraud-riskdb', source: 'fraud-service', target: 'risk-store', text: 'Write risk snapshot', kind: 'primary' },
      { id: 'e-auth-ledger', source: 'auth-service', target: 'ledger-db', text: 'Tx: hold + outbox', kind: 'primary' },
      { id: 'e-ledger-auth-err', source: 'ledger-db', target: 'auth-service', text: 'Tx timeout / deadlock', kind: 'error' },
      { id: 'e-dispute-db', source: 'dispute-service', target: 'dispute-db', text: 'Tx: case + outbox', kind: 'primary' },

      // Secondary velocity counter stream, upstream Redis error propagation & ops alert
      { id: 'e-dispute-vel', source: 'dispute-service', target: 'velocity-buffer', text: 'INCR refund velocity', kind: 'secondary' },
      { id: 'e-vel-dispute-err', source: 'velocity-buffer', target: 'dispute-service', text: 'Redis down → 503 / degrade', kind: 'error' },
      { id: 'e-vel-flusher', source: 'velocity-buffer', target: 'risk-aggregator', text: '10s window flush', kind: 'secondary' },
      { id: 'e-flusher-disputedb', source: 'risk-aggregator', target: 'dispute-db', text: 'Persist velocity flags', kind: 'feedback' },
      { id: 'e-vel-err', source: 'velocity-buffer', target: 'dlq-compliance', text: 'Redis outage → Alert Ops', kind: 'error', corridor: 'bottom' },

      // Stores -> Clearing Event Bus
      { id: 'e-risk-bus', source: 'risk-store', target: 'clearing-bus', text: 'RiskAlert event', kind: 'secondary' },
      { id: 'e-ledger-bus', source: 'ledger-db', target: 'clearing-bus', text: 'PaymentCaptured event', kind: 'primary' },
      { id: 'e-dispute-bus', source: 'dispute-db', target: 'clearing-bus', text: 'DisputeFiled event', kind: 'secondary' },

      // Clearing Bus -> Workers & Token Cache
      { id: 'e-bus-token', source: 'clearing-bus', target: 'token-cache', text: 'Revoke compromised PAN', kind: 'secondary' },
      { id: 'e-bus-settle', source: 'clearing-bus', target: 'settlement-worker', text: 'Queue settlement batch', kind: 'primary' },
      { id: 'e-bus-reconcile', source: 'clearing-bus', target: 'reconcile-worker', text: 'Trigger clawback flow', kind: 'secondary' },

      // Workers -> Sinks & Feedback
      { id: 'e-settle-bank', source: 'settlement-worker', target: 'bank-rail', text: 'Transmit ISO-20022 file', kind: 'primary' },
      { id: 'e-settle-dlq', source: 'settlement-worker', target: 'dlq-compliance', text: 'Bank NACK → Retry/DLQ', kind: 'error' },
      { id: 'e-reconcile-ledger', source: 'reconcile-worker', target: 'ledger-db', text: 'Post reversal journal', kind: 'feedback' },
      { id: 'e-reconcile-dlq', source: 'reconcile-worker', target: 'dlq-compliance', text: 'SLA breach → Escalate', kind: 'error' },

      // Auth Service long-span read from Bank Rail status / network clearing feed
      { id: 'e-auth-bank-bypass', source: 'auth-service', target: 'bank-rail', text: 'Realtime BIN routing', kind: 'bypass', corridor: 'inner' },
    ],
  };
});
