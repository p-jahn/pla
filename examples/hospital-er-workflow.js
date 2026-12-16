/**
 * Example 3: Healthcare Operations (Illustrative Showcase)
 * Dual-Entry Branching Emergency Department & Shared Diagnostics Network
 *
 * Synthetic, simplified topology showcase using general clinical triage
 * terminology — not a real medical workflow or clinical protocol.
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
    id: 'hospital-er-workflow',
    showcase: true,
    domain: 'Healthcare Operations',
    title: 'Dual-Entry Emergency Triage & Shared Diagnostics Network',
    description:
      'Asymmetric clinical network: walk-in and EMS ambulance arrivals enter separately, minor cases exit early to outpatient discharge, acute and trauma bays share bidirectional STAT imaging/lab/pharmacy services, and deteriorating cases escalate across tracks into surgery and ICU.',
    nodes: [
      // Two distinct patient entry points!
      {
        id: 'ems-arrival',
        text: '**EMS & Helipad Bay**\nPre-Hospital Radio Alert',
        role: 'entry',
        group: 'trauma',
        lanePreference: 'top',
        beforePosition: { x: 20, y: 440 },
      },
      {
        id: 'walkin-intake',
        text: '**Walk-In Reception**\nCheck-In · Symptom Screen',
        role: 'entry',
        group: 'acute',
        beforePosition: { x: 20, y: 120 },
      },

      // Triage hub (for walk-ins & stable EMS)
      {
        id: 'esi-triage',
        text: '**ESI Triage Desk**\nVitals · Acuity 1–5',
        role: 'hub',
        group: 'acute',
        priority: 1.8,
        beforePosition: { x: 270, y: 240 },
      },

      // Asymmetric care tracks: Trauma (top), Acute (middle), Fast-Track (bottom early exit!)
      {
        id: 'trauma-bay',
        text: '**Resuscitation Bay**\nESI 1 · Airway · Trauma',
        role: 'process',
        group: 'trauma',
        lanePreference: 'top',
        beforePosition: { x: 520, y: 455 },
      },
      {
        id: 'acute-beds',
        text: '**Acute Monitored Beds**\nESI 2–3 · Telemetry',
        role: 'hub',
        group: 'acute',
        priority: 2,
        beforePosition: { x: 520, y: 40 },
      },
      {
        id: 'fast-track',
        text: '**Fast-Track Clinic**\nESI 4–5 · Minor Care',
        role: 'process',
        group: 'minor',
        lanePreference: 'bottom',
        beforePosition: { x: 520, y: 245 },
      },

      // Early-exit discharge right after Fast-Track (plus reachable from Observation!)
      {
        id: 'outpatient-home',
        text: '**Outpatient Discharge**\nRx · Follow-Up Plan',
        role: 'auxiliary',
        group: 'minor',
        visual: { badge: 'DISCHARGE' },
        beforePosition: { x: 800, y: 45 },
      },

      // Shared Diagnostic Cluster (bidirectional STAT loops)
      {
        id: 'stat-imaging',
        text: '**STAT CT & X-Ray**\nTrauma Scan · PACS',
        role: 'process',
        group: 'trauma',
        lanePreference: 'top',
        visual: { style: 'store', badge: 'DIAGNOSTICS' },
        beforePosition: { x: 800, y: 455 },
      },
      {
        id: 'stat-lab',
        text: '**STAT Pathology Lab**\nTroponin · Blood Bank',
        role: 'process',
        group: 'acute',
        priority: 1.5,
        visual: { style: 'store', badge: 'DIAGNOSTICS' },
        beforePosition: { x: 800, y: 245 },
      },
      {
        id: 'ed-pharmacy',
        text: '**ED Clinical Pharmacy**\nIV Sepsis · Analgesics',
        role: 'process',
        group: 'minor',
        visual: { style: 'store', badge: 'PHARMACY' },
        beforePosition: { x: 1065, y: 385 },
      },

      // Downstream escalation & disposition stages (different depths!)
      {
        id: 'emergency-or',
        text: '**Emergency OR / Cath**\nSTEMI · Trauma Surgery',
        role: 'process',
        group: 'trauma',
        lanePreference: 'top',
        beforePosition: { x: 1065, y: 45 },
      },
      {
        id: 'obs-unit',
        text: '**Observation Unit**\n6–24h Serial Vitals',
        role: 'process',
        group: 'acute',
        priority: 1.5,
        beforePosition: { x: 1065, y: 215 },
      },

      // Final inpatient outcomes
      {
        id: 'icu-critical',
        text: '**Surgical / Medical ICU**\nVentilator · 1:1 Care',
        role: 'sink',
        group: 'trauma',
        lanePreference: 'top',
        beforePosition: { x: 1360, y: 350 },
      },
      {
        id: 'inpatient-ward',
        text: '**Inpatient Ward**\nMed-Surg Admission',
        role: 'sink',
        group: 'acute',
        priority: 1.5,
        beforePosition: { x: 1360, y: 120 },
      },
    ],
    edges: [
      // Dual entry flows (EMS can bypass triage straight to Resus Bay!)
      { id: 'er-walkin-tri', source: 'walkin-intake', target: 'esi-triage', text: 'Walk-in check-in', kind: 'primary' },
      { id: 'er-ems-tri', source: 'ems-arrival', target: 'esi-triage', text: 'Stable EMS handoff', kind: 'secondary' },
      { id: 'er-ems-trauma', source: 'ems-arrival', target: 'trauma-bay', text: 'Code Trauma direct bypass', kind: 'bypass', corridor: 'top' },

      // Triage -> 3 acuity tracks
      { id: 'er-tri-trauma', source: 'esi-triage', target: 'trauma-bay', text: 'ESI 1 Critical', kind: 'secondary' },
      { id: 'er-tri-acute', source: 'esi-triage', target: 'acute-beds', text: 'ESI 2–3 Acute', kind: 'primary' },
      { id: 'er-tri-fast', source: 'esi-triage', target: 'fast-track', text: 'ESI 4–5 Minor', kind: 'secondary' },

      // Cross-track deterioration escalation (Fast-Track -> Acute Beds)
      { id: 'er-fast-acute-esc', source: 'fast-track', target: 'acute-beds', text: 'Vitals drop → Upgrade', kind: 'error' },

      // Fast-Track -> Early Discharge + Pharmacy
      { id: 'er-fast-home', source: 'fast-track', target: 'outpatient-home', text: 'Treated & cleared', kind: 'primary' },
      { id: 'er-fast-rx', source: 'fast-track', target: 'ed-pharmacy', text: 'Tetanus / Rx order', kind: 'secondary' },

      // Trauma <-> STAT Imaging (bidirectional) + OR bypass
      { id: 'er-trauma-ct', source: 'trauma-bay', target: 'stat-imaging', text: 'STAT pan-scan', kind: 'primary' },
      { id: 'er-ct-trauma', source: 'stat-imaging', target: 'trauma-bay', text: 'Wet read (<8 min)', kind: 'response' },
      { id: 'er-trauma-or', source: 'trauma-bay', target: 'emergency-or', text: 'Massive bleed → OR', kind: 'bypass', corridor: 'top' },

      // Acute Beds <-> Shared Diagnostics (bidirectional STAT loops!)
      { id: 'er-acute-lab', source: 'acute-beds', target: 'stat-lab', text: 'Draw STAT panel', kind: 'primary' },
      { id: 'er-lab-acute', source: 'stat-lab', target: 'acute-beds', text: 'Critical panic alert', kind: 'error' },
      { id: 'er-acute-ct', source: 'acute-beds', target: 'stat-imaging', text: 'Chest / neuro CT', kind: 'secondary' },
      { id: 'er-acute-rx', source: 'acute-beds', target: 'ed-pharmacy', text: 'STAT IV antibiotics', kind: 'secondary' },
      { id: 'er-rx-acute', source: 'ed-pharmacy', target: 'acute-beds', text: 'Verified dose ready', kind: 'response' },

      // Diagnostics -> Downstream clinical disposition
      { id: 'er-ct-or', source: 'stat-imaging', target: 'emergency-or', text: 'Surgical lesion found', kind: 'primary' },
      { id: 'er-lab-obs', source: 'stat-lab', target: 'obs-unit', text: 'Serial troponin watch', kind: 'primary' },
      { id: 'er-rx-obs', source: 'ed-pharmacy', target: 'obs-unit', text: 'Continue IV protocol', kind: 'secondary' },

      // Disposition outcomes & Code Blue escalations
      { id: 'er-or-icu', source: 'emergency-or', target: 'icu-critical', text: 'Post-op ICU transfer', kind: 'primary' },
      { id: 'er-obs-ward', source: 'obs-unit', target: 'inpatient-ward', text: 'Admit med-surg bed', kind: 'primary' },
      { id: 'er-obs-home', source: 'obs-unit', target: 'outpatient-home', text: 'Stable → Discharge', kind: 'feedback' },
      { id: 'er-obs-icu-err', source: 'obs-unit', target: 'icu-critical', text: 'Sepsis / Code Blue', kind: 'error' },
    ],
  };
});
