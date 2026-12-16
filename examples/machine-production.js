/**
 * Example 2: Machine Production Process Flow (Illustrative Showcase)
 * Convergent Multi-Feeder EV Battery Pack Assembly Line
 *
 * Synthetic, simplified topology showcase using general battery-manufacturing
 * terminology — not a real factory procedure or safety specification.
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
    id: 'machine-production',
    showcase: true,
    domain: 'Machine Production Flow',
    title: 'Multi-Feeder EV Battery Pack Assembly Line',
    description:
      'Convergent manufacturing topology: three independent raw-material feeder lines of different depths (cells, enclosure tray, BMS harness) merge into a central integration bottleneck before splitting into parallel conditioning/leak test bays with upstream rework loops.',
    nodes: [
      // Three independent raw-material entries!
      {
        id: 'cell-intake',
        text: '**Cell Module Intake**\n21700 Lots · OCV Scan',
        role: 'entry',
        group: 'cells',
        lanePreference: 'top',
        beforePosition: { x: 20, y: 455 },
      },
      {
        id: 'tray-intake',
        text: '**Cast Tray Intake**\nAl-6061 · Vision Check',
        role: 'entry',
        group: 'housing',
        beforePosition: { x: 20, y: 50 },
      },
      {
        id: 'bms-intake',
        text: '**BMS & Harness Kit**\nPre-Flashed · Serialized',
        role: 'entry',
        group: 'electronics',
        lanePreference: 'bottom',
        beforePosition: { x: 20, y: 245 },
      },

      // Asymmetric feeder stages: Cells (2 stages), Tray (1 stage), BMS (direct + bench check)
      {
        id: 'cell-grading',
        text: '**IR & Capacity Grader**\nMatch ±2mΩ Bins',
        role: 'process',
        group: 'cells',
        lanePreference: 'top',
        beforePosition: { x: 280, y: 450 },
      },
      {
        id: 'busbar-weld',
        text: '**Laser Busbar Welder**\n6kW Fiber · Argon Shield',
        role: 'process',
        group: 'cells',
        lanePreference: 'top',
        beforePosition: { x: 540, y: 215 },
      },
      {
        id: 'cnc-seal-prep',
        text: '**CNC & Gasket Prep**\nTIM Paste · IP68 Groove',
        role: 'process',
        group: 'housing',
        beforePosition: { x: 300, y: 55 },
      },
      {
        id: 'bms-bench',
        text: '**HIL Harness Bench**\nCAN Bus · Contactor Check',
        role: 'auxiliary',
        group: 'electronics',
        beforePosition: { x: 300, y: 245 },
      },

      // Central convergent bottleneck!
      {
        id: 'pack-integration',
        text: '**Main Pack Integration**\nStack · Torque · HV Plug',
        role: 'hub',
        group: 'integration',
        priority: 2.2,
        beforePosition: { x: 785, y: 240 },
      },

      // Downstream conditioning & parallel QA test chambers
      {
        id: 'hv-conditioning',
        text: '**HV Charge & Balancing**\n400V Cycle · SOC 30%',
        role: 'process',
        group: 'integration',
        priority: 1.5,
        beforePosition: { x: 1045, y: 65 },
      },
      {
        id: 'helium-leak',
        text: '**Helium Leak Chamber**\n1.5 bar Decay · IP68',
        role: 'process',
        group: 'qa',
        lanePreference: 'top',
        visual: { style: 'store', badge: 'QA GATE' },
        beforePosition: { x: 1295, y: 410 },
      },
      {
        id: 'thermal-hipot',
        text: '**Thermal & Hi-Pot Rig**\n3kV Isolation · IR Scan',
        role: 'process',
        group: 'qa',
        priority: 1.5,
        visual: { style: 'store', badge: 'QA GATE' },
        beforePosition: { x: 1295, y: 210 },
      },
      {
        id: 'mes-cert',
        text: '**MES Digital Passport**\nTraceability · EU Cert',
        role: 'process',
        group: 'qa',
        lanePreference: 'top',
        visual: { style: 'auxiliary', badge: 'TRACEABILITY' },
        beforePosition: { x: 1045, y: 410 },
      },

      // End-of-line sinks
      {
        id: 'pallet-dispatch',
        text: '**Automated Dispatch**\nAGV Pallet · Dock Out',
        role: 'sink',
        group: 'integration',
        priority: 1.5,
        beforePosition: { x: 1565, y: 120 },
      },
      {
        id: 'quarantine-mrb',
        text: '**MRB Scrap Quarantine**\nDischarge · Teardown',
        role: 'sink',
        group: 'faults',
        lanePreference: 'bottom',
        beforePosition: { x: 1565, y: 375 },
      },
    ],
    edges: [
      // Top feeder: Cell Intake -> Grading -> Laser Busbar Weld -> Integration
      { id: 'mp-cell-grade', source: 'cell-intake', target: 'cell-grading', text: 'Raw cell trays', kind: 'primary' },
      { id: 'mp-grade-weld', source: 'cell-grading', target: 'busbar-weld', text: 'Matched module bank', kind: 'primary' },
      { id: 'mp-weld-int', source: 'busbar-weld', target: 'pack-integration', text: 'Welded cell array', kind: 'primary' },
      { id: 'mp-weld-grade-rw', source: 'busbar-weld', target: 'cell-grading', text: 'Tab mismatch → Re-bin', kind: 'response' },

      // Middle feeder: Tray Intake -> CNC & Seal -> Integration
      { id: 'mp-tray-cnc', source: 'tray-intake', target: 'cnc-seal-prep', text: 'Raw cast housing', kind: 'primary' },
      { id: 'mp-cnc-int', source: 'cnc-seal-prep', target: 'pack-integration', text: 'Sealed enclosure tray', kind: 'primary' },

      // Bottom feeder: BMS Intake -> HIL Bench -> Integration
      { id: 'mp-bms-bench', source: 'bms-intake', target: 'bms-bench', text: 'Harness & controller', kind: 'primary' },
      { id: 'mp-bench-int', source: 'bms-bench', target: 'pack-integration', text: 'Verified BMS loom', kind: 'secondary' },
      { id: 'mp-bench-quar', source: 'bms-bench', target: 'quarantine-mrb', text: 'Dead CAN → Reject kit', kind: 'error', corridor: 'bottom' },

      // Integration -> Conditioning + Rework feedbacks
      { id: 'mp-int-hv', source: 'pack-integration', target: 'hv-conditioning', text: 'Assembled 400V pack', kind: 'primary' },
      { id: 'mp-int-cnc-fb', source: 'pack-integration', target: 'cnc-seal-prep', text: 'Gasket pinch → Re-bead', kind: 'feedback' },

      // Conditioning -> Dual QA bays & MES audit
      { id: 'mp-hv-leak', source: 'hv-conditioning', target: 'helium-leak', text: 'Sealed pack unit', kind: 'secondary' },
      { id: 'mp-hv-hipot', source: 'hv-conditioning', target: 'thermal-hipot', text: 'Balanced HV load', kind: 'primary' },
      { id: 'mp-hv-mes', source: 'hv-conditioning', target: 'mes-cert', text: 'Cycle curve telemetry', kind: 'bypass', corridor: 'top' },

      // Top telemetry bypass from Cell Grading directly to MES Digital Passport
      { id: 'mp-grade-mes', source: 'cell-grading', target: 'mes-cert', text: 'Cell lot genealogy', kind: 'bypass', corridor: 'top' },

      // QA Bays -> Dispatch / MES / Rework / Quarantine
      { id: 'mp-leak-dispatch', source: 'helium-leak', target: 'pallet-dispatch', text: 'IP68 leak pass', kind: 'secondary' },
      { id: 'mp-hipot-dispatch', source: 'thermal-hipot', target: 'pallet-dispatch', text: 'EOL HV cert pass', kind: 'primary' },
      { id: 'mp-mes-dispatch', source: 'mes-cert', target: 'pallet-dispatch', text: 'Print pack passport', kind: 'secondary' },

      // Bidirectional QA verification & fault escalations
      { id: 'mp-hipot-hv-fb', source: 'thermal-hipot', target: 'hv-conditioning', text: 'Cell drift → Re-balance', kind: 'response' },
      { id: 'mp-leak-quar', source: 'helium-leak', target: 'quarantine-mrb', text: 'Micro-leak → Strip', kind: 'error' },
      { id: 'mp-hipot-quar', source: 'thermal-hipot', target: 'quarantine-mrb', text: 'Isolation <500MΩ halt', kind: 'error' },
      { id: 'mp-int-quar', source: 'pack-integration', target: 'quarantine-mrb', text: 'HV short → Safe hold', kind: 'error', corridor: 'bottom' },
    ],
  };
});
