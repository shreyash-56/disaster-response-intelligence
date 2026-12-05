import React, { useState, useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  ShieldAlert,
  ShieldCheck,
  Radio,
  MapPin,
  Users,
  HeartPulse,
  Package,
  Clock,
  CheckCircle2,
  XCircle,
  Edit3,
  Search,
  Send,
  Loader2,
  Sparkles,
  Languages,
  Code,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Trash2,
  Copy,
  AlertCircle,
  Info,
  Activity,
  FileText,
  Save,
  X,
  GitMerge,
  Cpu,
  WifiOff,
  Wifi,
  Layers,
  Terminal,
  BookOpen,
  Shield,
  ArrowRight,
  Check
} from 'lucide-react';

// ============================================================================
// 1. MODULAR, VERSIONED MULTI-AGENT PROMPT & SCHEMA REGISTRY
// ============================================================================
const AGENT_REGISTRY = {
  extractor: {
    id: 'extractor-v1.4.2',
    stage: 1,
    name: 'Extractor Agent',
    version: 'v1.4.2',
    model: 'gemini-3-flash-preview',
    role: 'Multilingual Entity, Location Evidence & Prank Signal Parser',
    systemPrompt: `You are Stage 1: Extractor (extractor-v1.4.2) in a State Emergency Operations Center (SEOC).
Parse raw, code-mixed citizen distress messages in Hindi, Hinglish, Bengali, Romanized Bengali ("Benglish"), and English.
Rules:
1. Extract "location" ONLY if a concrete street, ward, station, landmark, or locality is explicitly present. Set "location" to null if absent—NEVER fabricate or guess locations.
2. Capture exact supporting text in "location_evidence" (or null if none).
3. Extract integer "people_count" (null if unknown), "injuries", "resources_needed" (array), "language", "confidence" (0.0-1.0), and "prank_likelihood" (0.0-1.0).
4. Provide a concise English "normalized_summary" preserving factual details.`,
    schemaContract: `{
  "language": "string",
  "location": "string | null",
  "location_evidence": "string | null",
  "people_count": "integer | null",
  "injuries": "string",
  "resources_needed": "string[]",
  "confidence": "number (0..1)",
  "prank_likelihood": "number (0..1)",
  "normalized_summary": "string"
}`
  },
  prioritizer: {
    id: 'prioritizer-v2.1.0',
    stage: 2,
    name: 'Prioritizer Agent',
    version: 'v2.1.0',
    model: 'gemini-3-flash-preview',
    role: 'Life-Safety Risk Stratification & Explainable Urgency Scorer',
    systemPrompt: `You are Stage 2: Prioritizer (prioritizer-v2.1.0).
Evaluate structured extraction output to assign strictly one urgency tier: "Critical" | "High" | "Medium" | "Low".
- Critical: Active drowning/rising floodwater with trapped victims, submerged live electrical wires, severe trauma/bleeding, trapped children/elderly, obstetric emergency.
- High: Urgent life-sustaining medicine (insulin/oxygen), stranded victims without immediate drowning risk, major arterial blockage hindering rescue.
- Medium: Food/drinking water shortage, non-critical shelter request, localized waterlogging without entrapment.
- Low: Minor inconvenience, general query, or suspected prank/spam.
Provide a concise, operator-grade "urgency_reason" explaining why this tier was assigned.`,
    schemaContract: `{
  "urgency": "'Critical' | 'High' | 'Medium' | 'Low'",
  "urgency_reason": "string"
}`
  },
  deduper: {
    id: 'deduper-v1.3.0',
    stage: 3,
    name: 'Deduper Agent',
    version: 'v1.3.0',
    model: 'gemini-3-flash-preview',
    role: 'Location-Gated Incident Correlation & Safe Merge Engine',
    systemPrompt: `You are Stage 3: Deduper (deduper-v1.3.0).
Compare incoming incident reports against active control room incidents and batch siblings.
CRITICAL SAFETY INVARIANT:
- You MAY merge two reports into the same incident ONLY WHEN BOTH have concrete, matching geographic/landmark location evidence (location !== null and semantic location overlap on the same emergency).
- NEVER merge reports when location is null or location evidence is missing/ambiguous. If location is null, explicitly emit "DEDUPE_SKIPPED: Missing location evidence".
- When merging, preserve all raw citizen messages, take the conservative max of victim counts, and union needed resources.`,
    schemaContract: `{
  "merge_target_id": "string | null",
  "dedupe_decision": "'MERGED' | 'NEW_INCIDENT' | 'DEDUPE_SKIPPED: Missing location evidence'",
  "dedupe_rationale": "string"
}`
  },
  planner: {
    id: 'planner-v1.2.1',
    stage: 4,
    name: 'Planner Agent',
    version: 'v1.2.1',
    model: 'gemini-3-flash-preview',
    role: 'Advisory-Only Tactical Team & Resource Recommendation Engine',
    systemPrompt: `You are Stage 4: Planner (planner-v1.2.1).
Generate prioritized, ADVISORY-ONLY response suggestions ("recommended_teams" and "recommended_resources" ranked 1..N in priority order).
STRICT POLICY:
- NEVER auto-dispatch units or claim units have been dispatched.
- Every plan must frame teams/resources strictly as operator suggestions awaiting human verification and command authorization.`,
    schemaContract: `{
  "recommended_teams": "string[] (ranked priority order)",
  "recommended_resources": "string[] (ranked priority order)",
  "advisory_note": "string"
}`
  },
  auditor: {
    id: 'auditor-v1.5.0',
    stage: 5,
    name: 'Auditor Agent',
    version: 'v1.5.0',
    model: 'gemini-3-flash-preview',
    role: 'Safety Verification, Hallucination Guard & Human-in-the-Loop Gatekeeper',
    systemPrompt: `You are Stage 5: Auditor (auditor-v1.5.0).
Audit outputs from Extractor, Prioritizer, Deduper, and Planner before presenting to a human operator.
Flag "needs_verification: true" and populate "audit_flags" whenever:
1. location is null ("MISSING_LOCATION")
2. confidence < 0.72 ("LOW_CONFIDENCE")
3. prank_likelihood >= 0.55 ("SUSPECTED_PRANK")
4. urgency is Critical/High with ambiguous details ("HIGH_STAKES_UNVERIFIED")
5. duplicate merge occurred ("MERGED_REPORT_REVIEW")`,
    schemaContract: `{
  "needs_verification": "boolean",
  "audit_flags": "string[]",
  "audit_summary": "string"
}`
  }
};

// ============================================================================
// 2. INITIAL PRE-POPULATED TRIAGE QUEUE
// ============================================================================
const INITIAL_INCIDENTS = [
  {
    id: 'INC-9012',
    timestamp: '12:04:18',
    status: 'pending', // 'pending' | 'confirmed' | 'rejected'
    engine: 'GEMINI_MULTI_AGENT',
    language: 'Benglish (Romanized Bengali + English)',
    location: 'Howrah Station, Platform 1 / Subway Road',
    location_evidence: 'Howrah station er pashe',
    people_count: 4,
    injuries: 'None reported (Hypothermia risk)',
    normalized_summary: '4 citizens trapped on a rooftop near Howrah Station amid rapidly rising floodwater requesting immediate boat rescue.',
    urgency: 'Critical',
    urgency_reason: 'Four victims actively stranded on a rooftop with rising floodwater near a major transit hub; immediate water evacuation required.',
    confidence: 0.96,
    prank_likelihood: 0.02,
    merged_count: 2,
    merged_reports: [
      {
        timestamp: '12:04:18',
        text: 'Howrah station er pashe jol bhorti, 4 jon roof e atke ache plz boat pathan 🆘🌊',
        language: 'Benglish'
      },
      {
        timestamp: '12:05:02',
        text: 'Urgent!! 4 people stuck on building roof beside Howrah station subway water rising fast',
        language: 'English'
      }
    ],
    recommended_teams: [
      '1. NDRF Swift-Water Boat Unit (Sector North)',
      '2. Howrah River Police Rescue Patrol',
      '3. Basic Life Support (BLS) Ambulance Standby'
    ],
    recommended_resources: [
      '1. Inflatable Motor Rescue Boat (x1)',
      '2. Life Jackets & Throw Bags (x6)',
      '3. Thermal Blankets & First-Aid Kit'
    ],
    advisory_note: 'Suggested staging via Howrah Bridge approach road; verify rooftop access height with caller prior to launch.',
    needs_verification: true,
    audit_flags: ['MERGED_REPORT_REVIEW', 'HIGH_STAKES_UNVERIFIED'],
    audit_summary: '2 corroborating reports merged on matching Howrah Station landmark. Human verification required before dispatching NDRF boat.',
    agent_trace: [
      { agent: 'extractor-v1.4.2', status: 'OK', detail: 'Extracted location="Howrah Station" (evidence: "Howrah station er pashe"), people=4, conf=0.96.' },
      { agent: 'prioritizer-v2.1.0', status: 'OK', detail: 'Assigned Critical: Trapped rooftop victims + rising floodwater.' },
      { agent: 'deduper-v1.3.0', status: 'MERGED', detail: 'Merged 2 reports sharing concrete landmark evidence ("Howrah Station").' },
      { agent: 'planner-v1.2.1', status: 'ADVISORY', detail: 'Ranked 3 response teams & 3 rescue resources (Advisory only; auto-dispatch blocked).' },
      { agent: 'auditor-v1.5.0', status: 'FLAGGED', detail: 'Flags: MERGED_REPORT_REVIEW, HIGH_STAKES_UNVERIFIED -> Routed to operator confirmation.' }
    ]
  },
  {
    id: 'INC-9013',
    timestamp: '12:06:41',
    status: 'pending',
    engine: 'GEMINI_MULTI_AGENT',
    language: 'Hinglish (Romanized Hindi + English)',
    location: 'Sector 5, Salt Lake (near Webel More)',
    location_evidence: 'sector 5 salt lake mein',
    people_count: null,
    injuries: 'None reported (Lethal electrocution hazard)',
    normalized_summary: 'Live high-tension electrical wire snapped into standing floodwater in Sector 5, Salt Lake, energizing the water.',
    urgency: 'Critical',
    urgency_reason: 'Submerged live electrical wire in pedestrian floodwater creates an immediate lethal electrocution radius.',
    confidence: 0.94,
    prank_likelihood: 0.03,
    merged_count: 1,
    merged_reports: [
      {
        timestamp: '12:06:41',
        text: 'Bhaiya sector 5 salt lake mein bijli ka taar gira hai paani mein current hai bachao ⚡😨',
        language: 'Hinglish'
      }
    ],
    recommended_teams: [
      '1. Bidhannagar Electrical Grid Emergency Isolation Squad',
      '2. Salt Lake Traffic & Local Police Cordon Unit',
      '3. Fire & Emergency Services Hazmat Tender'
    ],
    recommended_resources: [
      '1. Feeder Substation Remote Trip / Line Cut-off',
      '2. Insulated High-Voltage Line Hooks & Barricades',
      '3. Public Loudspeaker Warning Vehicle'
    ],
    advisory_note: 'Coordinate grid feeder shutdown BEFORE any rescue personnel enter standing water in Sector 5.',
    needs_verification: false,
    audit_flags: [],
    audit_summary: 'High confidence (94%) with explicit Sector 5 landmark. Cleared for operator dispatch authorization.',
    agent_trace: [
      { agent: 'extractor-v1.4.2', status: 'OK', detail: 'Extracted location="Sector 5, Salt Lake", hazard="live wire in water", conf=0.94.' },
      { agent: 'prioritizer-v2.1.0', status: 'OK', detail: 'Assigned Critical: Immediate electrocution hazard in standing floodwater.' },
      { agent: 'deduper-v1.3.0', status: 'NEW', detail: 'No active Sector 5 electrical incidents found. Created new incident.' },
      { agent: 'planner-v1.2.1', status: 'ADVISORY', detail: 'Prioritized Electrical Grid Isolation Squad #1 ahead of water entry.' },
      { agent: 'auditor-v1.5.0', status: 'PASS', detail: 'Passed confidence & location checks. Awaiting human dispatch approval.' }
    ]
  },
  {
    id: 'INC-9014',
    timestamp: '12:08:15',
    status: 'pending',
    engine: 'GEMINI_MULTI_AGENT',
    language: 'English',
    location: null,
    location_evidence: null,
    people_count: 3,
    injuries: 'None reported (2 children in distress)',
    normalized_summary: 'Caller and 2 children trapped on ground floor as water enters rapidly; no address or landmark provided.',
    urgency: 'Critical',
    urgency_reason: 'Vulnerable children trapped in rising indoor water, though dispatch is blocked until caller location is verified.',
    confidence: 0.64,
    prank_likelihood: 0.08,
    merged_count: 1,
    merged_reports: [
      {
        timestamp: '12:08:15',
        text: 'Help stuck inside house 2 kids crying water coming in fast plz save us 😭😭',
        language: 'English'
      }
    ],
    recommended_teams: [
      '1. Control Room Telecom Callback / Cell-Tower Triangulation Desk',
      '2. Nearest Zonal QRT (Quick Response Team) — Hold until GPS confirmed'
    ],
    recommended_resources: [
      '1. SMS GPS Pin Link / Caller ID Lookup',
      '2. Inflatable Dinghy (Standby pending coordinates)'
    ],
    advisory_note: 'DO NOT DISPATCH FIELD UNITS YET — Location is null. Deduper strictly blocked merging with other unlocated calls.',
    needs_verification: true,
    audit_flags: ['MISSING_LOCATION', 'LOW_CONFIDENCE', 'HIGH_STAKES_UNVERIFIED'],
    audit_summary: 'Location is null. Deduper skipped merge (missing location evidence). Operator must call back and populate location.',
    agent_trace: [
      { agent: 'extractor-v1.4.2', status: 'WARN', detail: 'location=null (no landmark/street in text), people=3, conf=0.64.' },
      { agent: 'prioritizer-v2.1.0', status: 'OK', detail: 'Assigned Critical: Children trapped with rising water.' },
      { agent: 'deduper-v1.3.0', status: 'SKIPPED', detail: 'DEDUPE_SKIPPED: Missing location evidence. Never merge without location.' },
      { agent: 'planner-v1.2.1', status: 'ADVISORY', detail: 'Recommended Telecom Callback Desk #1 before physical unit allocation.' },
      { agent: 'auditor-v1.5.0', status: 'FLAGGED', detail: 'Flags: MISSING_LOCATION, LOW_CONFIDENCE -> Mandatory operator edit/verification.' }
    ]
  },
  {
    id: 'INC-9015',
    timestamp: '12:09:50',
    status: 'pending',
    engine: 'GEMINI_MULTI_AGENT',
    language: 'English',
    location: null,
    location_evidence: null,
    people_count: null,
    injuries: 'None reported',
    normalized_summary: 'Apparent joke/prank message asking for pizza and joking about floodwater.',
    urgency: 'Low',
    urgency_reason: 'Non-emergency slang and laughing emojis indicate a prank/spam submission rather than genuine distress.',
    confidence: 0.22,
    prank_likelihood: 0.93,
    merged_count: 1,
    merged_reports: [
      {
        timestamp: '12:09:50',
        text: 'Bro send hot pizza lol flood is crazy 😂🍕 party on terrace',
        language: 'English'
      }
    ],
    recommended_teams: [
      '1. No Field Response Recommended (Verify & Reject)'
    ],
    recommended_resources: [],
    advisory_note: 'Flagged as likely prank (93% prank score). Confirm false alarm and reject to keep queue clean.',
    needs_verification: true,
    audit_flags: ['SUSPECTED_PRANK', 'MISSING_LOCATION', 'LOW_CONFIDENCE'],
    audit_summary: 'High prank likelihood (0.93). Queued for quick operator rejection.',
    agent_trace: [
      { agent: 'extractor-v1.4.2', status: 'WARN', detail: 'location=null, prank_likelihood=0.93, conf=0.22.' },
      { agent: 'prioritizer-v2.1.0', status: 'OK', detail: 'Assigned Low: No credible threat to life or property.' },
      { agent: 'deduper-v1.3.0', status: 'SKIPPED', detail: 'DEDUPE_SKIPPED: Missing location evidence.' },
      { agent: 'planner-v1.2.1', status: 'ADVISORY', detail: 'Advised zero field resource allocation.' },
      { agent: 'auditor-v1.5.0', status: 'FLAGGED', detail: 'Flags: SUSPECTED_PRANK -> Operator rejection recommended.' }
    ]
  }
];

// ============================================================================
// 3. PRESET TEST SCENARIOS (Demonstrating Dedupe, Missing Loc, Multilingual, Prank)
// ============================================================================
const TEST_SCENARIO_PRESETS = [
  {
    id: 'dedupe-match',
    label: 'Duplicate Pair (Same Location → Safe Merge)',
    description: 'Two citizens in Behala Chowrasta reporting the same trapped elderly couple in Benglish & English.',
    messages: [
      'Behala Chowrasta er kache 2 jon buro manush ground floor e atke ache, jol barchhe help!',
      'Emergency at Behala Chowrasta crossing: 2 senior citizens trapped in flooded house need rescue'
    ]
  },
  {
    id: 'no-loc-pair',
    label: 'Unlocated Pair (No Location → Never Merge)',
    description: 'Two distress texts missing locations—verifies Deduper refuses to merge without location evidence.',
    messages: [
      'Plz help water entering bedroom very fast 3 people stuck 🙏😭',
      'Bhaiya paani ghar ke andar aa gaya hai bachao jaldi 3 log hain'
    ]
  },
  {
    id: 'surge-batch',
    label: 'Full 6-Message Multi-Language Surge',
    description: 'Mixed Hindi, Benglish, English, medical emergency, duplicate Howrah report, and prank.',
    messages: [
      'Howrah station subway road pe 4 log chhat pe phanse hain boat bhejo jaldi',
      'Dumdum cantonment er kache ekta pregnant lady ke hospital niye jete hobe, rasta jol e block 🚑',
      'Tree fallen blocking Park Street crossing near metro gate, traffic & ambulance stuck',
      'Barasat station road e drinking water r baby food shesh, 12 families stranded',
      'Plz send boat immediately water at chest level!!',
      'Free cyclone recharge 999rs click fast 😂😂🔥'
    ]
  }
];

const URGENCY_WEIGHT = {
  Critical: 4,
  High: 3,
  Medium: 2,
  Low: 1
};

const URGENCY_THEME = {
  Critical: {
    badge: 'bg-red-500/20 text-red-300 border-red-500/60 shadow-[0_0_12px_rgba(239,68,68,0.3)]',
    cardBorder: 'border-l-4 border-l-red-500 border-slate-800',
    dot: 'bg-red-500'
  },
  High: {
    badge: 'bg-orange-500/20 text-orange-300 border-orange-500/50',
    cardBorder: 'border-l-4 border-l-orange-500 border-slate-800',
    dot: 'bg-orange-500'
  },
  Medium: {
    badge: 'bg-amber-500/20 text-amber-300 border-amber-500/50',
    cardBorder: 'border-l-4 border-l-amber-400 border-slate-800',
    dot: 'bg-amber-400'
  },
  Low: {
    badge: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
    cardBorder: 'border-l-4 border-l-sky-500 border-slate-800',
    dot: 'bg-sky-400'
  }
};

// ============================================================================
// 4. DETERMINISTIC HEURISTIC FALLBACK ENGINE (5-STAGE LOCAL PIPELINE)
// ============================================================================
const KNOWN_LOCATIONS = [
  { pattern: /howrah\s*(station|bridge|maidan)?/i, canonical: 'Howrah Station / Howrah' },
  { pattern: /sector\s*5|salt\s*lake|bidhannagar/i, canonical: 'Sector 5, Salt Lake' },
  { pattern: /behala\s*(chowrasta)?/i, canonical: 'Behala Chowrasta, Kolkata' },
  { pattern: /dumdum|dum\s*dum/i, canonical: 'Dum Dum Cantonment' },
  { pattern: /park\s*street/i, canonical: 'Park Street Crossing, Kolkata' },
  { pattern: /barasat/i, canonical: 'Barasat Station Road' },
  { pattern: /siliguri/i, canonical: 'Siliguri Junction' },
  { pattern: /sunderbans|sundarbans/i, canonical: 'Sunderbans Delta Sector' },
  { pattern: /ultadanga/i, canonical: 'Ultadanga VIP Road' },
  { pattern: /jadavpur/i, canonical: 'Jadavpur 8B Bus Stand' },
  { pattern: /ballygunge/i, canonical: 'Ballygunge Phari, Kolkata' },
  { pattern: /uluberia/i, canonical: 'Uluberia Station Road' }
];

function normalizeLocKey(loc) {
  if (!loc) return null;
  return loc
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !['near', 'road', 'crossing', 'kolkata', 'station', 'the', 'and'].includes(w))
    .slice(0, 2)
    .join('_');
}

function runHeuristicFallbackPipeline(messages, existingIncidents, onStageUpdate) {
  const nowStr = new Date().toLocaleTimeString('en-IN', { hour12: false });

  // Stage 1: Extractor
  onStageUpdate?.(1, 'Extractor (Rule-Based)');
  const extracted = messages.map((raw) => {
    const lower = raw.toLowerCase();

    // Language detection
    const hasBengali = /\b(jol|bhorti|atke|ache|pathan|buro|manush|kache|ekta|niye|jete|hobe|barchhe|chhad|bari)\b/i.test(lower);
    const hasHindi = /\b(bhaiya|paani|pani|log|phanse|bachao|jaldi|bijli|taar|ghar|andar|bhejo|hain)\b/i.test(lower);
    let language = 'English';
    if (hasBengali && hasHindi) language = 'Hindi-Bengali-English Mix';
    else if (hasBengali) language = 'Benglish (Romanized Bengali + English)';
    else if (hasHindi) language = 'Hinglish (Romanized Hindi + English)';

    // Location extraction (STRICT: null if no concrete match)
    let location = null;
    let location_evidence = null;
    for (const loc of KNOWN_LOCATIONS) {
      const m = raw.match(loc.pattern);
      if (m) {
        location = loc.canonical;
        location_evidence = m[0];
        break;
      }
    }

    // People count extraction
    let people_count = null;
    const peopleMatch = lower.match(/(\d+)\s*(jon|log|people|persons|kids|children|families|manush|senior)/i);
    if (peopleMatch) {
      people_count = parseInt(peopleMatch[1], 10);
    } else if (/pregnant\s*lady|ekta\s*pregnant/i.test(lower)) {
      people_count = 1;
    }

    // Prank detection
    const isPrank = /(pizza|party|free\s*recharge|click\s*link|999rs|lol|😂)/i.test(lower);
    const prank_likelihood = isPrank ? 0.91 : 0.05;

    // Injuries / medical
    let injuries = 'None reported';
    if (/pregnant/i.test(lower)) injuries = 'Pregnant patient requiring urgent hospital transport';
    else if (/bleeding|injured|fracture|trauma/i.test(lower)) injuries = 'Trauma / bleeding injury reported';
    else if (/insulin|oxygen|sans|breathing/i.test(lower)) injuries = 'Critical medical / respiratory dependency';
    else if (/current|electric|bijli/i.test(lower)) injuries = 'Electrocution hazard in floodwater';

    // Resources needed
    const resources = [];
    if (!isPrank) {
      if (/(boat|roof|chhad|chhat|trapped|atke|phanse|chest\s*level)/i.test(lower)) resources.push('Rescue Boat');
      if (/(pregnant|hospital|ambulance|injured|bleeding|insulin|doctor)/i.test(lower)) resources.push('Ambulance / Medical Team');
      if (/(current|electric|bijli|taar|spark)/i.test(lower)) resources.push('Electrical Power Cut-off Squad');
      if (/(tree|block|rasta)/i.test(lower)) resources.push('Road / Tree Clearing Crew');
      if (/(water|drinking|khabar|food|baby\s*food)/i.test(lower)) resources.push('Drinking Water & Relief Ration');
      if (resources.length === 0) resources.push('Zonal Field Assessment Team');
    }

    const confidence = isPrank ? 0.24 : location ? 0.84 : 0.58;

    return {
      raw_text: raw,
      language,
      location,
      location_evidence,
      people_count,
      injuries,
      resources_needed: resources,
      confidence,
      prank_likelihood,
      normalized_summary: isPrank
        ? `Suspected prank/spam message: "${raw}"`
        : `${people_count ? `${people_count} person(s) affected` : 'Distress report'}${location ? ` at ${location}` : ' (Location unspecified)'}: ${raw}`
    };
  });

  // Stage 2: Prioritizer
  onStageUpdate?.(2, 'Prioritizer (Rule-Based)');
  const prioritized = extracted.map((item) => {
    const lower = item.raw_text.toLowerCase();
    let urgency = 'Medium';
    let urgency_reason = 'Localized distress or supply shortage requiring scheduled relief dispatch.';

    if (item.prank_likelihood >= 0.6) {
      urgency = 'Low';
      urgency_reason = 'Heuristic prank/spam indicators detected (slang/emojis/promotional text); zero emergency threat.';
    } else if (
      /(roof|chhad|chhat|drowning|chest\s*level|current|bijli|pregnant|bleeding|kids|children|buro|senior)/i.test(lower)
    ) {
      urgency = 'Critical';
      urgency_reason = 'Immediate life-safety threat (trapped victims, rising floodwater, electrocution hazard, or vulnerable medical/child case).';
    } else if (/(trapped|atke|phanse|ambulance|hospital|tree|block|insulin)/i.test(lower)) {
      urgency = 'High';
      urgency_reason = 'Urgent rescue, medical transport, or arterial route clearance required to prevent escalation.';
    }

    return { ...item, urgency, urgency_reason };
  });

  // Stage 3: Deduper (STRICT INVARIANT: Never merge if location is null)
  onStageUpdate?.(3, 'Deduper (Location-Gated)');
  const workingPool = existingIncidents.map((inc) => ({
    ...inc,
    merged_reports: [...inc.merged_reports]
  }));
  const newCreated = [];

  prioritized.forEach((item, idx) => {
    const itemLocKey = normalizeLocKey(item.location);

    if (!item.location || !itemLocKey) {
      // NEVER merge when location is missing
      const created = buildIncidentCard({
        item,
        id: `INC-${Math.floor(9100 + Math.random() * 850 + idx)}`,
        timestamp: nowStr,
        engine: 'HEURISTIC_FALLBACK',
        dedupeStatus: 'SKIPPED',
        dedupeDetail: 'DEDUPE_SKIPPED: Missing location evidence. Strict safety rule prohibits merging unlocated reports.'
      });
      newCreated.push(created);
      return;
    }

    // Search active non-rejected incidents for matching location evidence
    const candidatePool = [...workingPool, ...newCreated].filter((inc) => inc.status !== 'rejected' && inc.location);
    const match = candidatePool.find((inc) => {
      const existingKey = normalizeLocKey(inc.location);
      return existingKey && (existingKey === itemLocKey || existingKey.includes(itemLocKey) || itemLocKey.includes(existingKey));
    });

    if (match) {
      match.merged_count += 1;
      match.merged_reports.push({
        timestamp: nowStr,
        text: item.raw_text,
        language: item.language
      });
      if (item.people_count !== null) {
        match.people_count = Math.max(match.people_count || 0, item.people_count);
      }
      if (URGENCY_WEIGHT[item.urgency] > URGENCY_WEIGHT[match.urgency]) {
        match.urgency = item.urgency;
        match.urgency_reason = item.urgency_reason;
      }
      match.needs_verification = true;
      if (!match.audit_flags.includes('MERGED_REPORT_REVIEW')) {
        match.audit_flags = [...match.audit_flags, 'MERGED_REPORT_REVIEW'];
      }
      match.audit_summary = `Merged ${match.merged_count} citizen reports with matching location evidence (${match.location}). Operator review required.`;
      match.agent_trace.push({
        agent: 'deduper-v1.3.0 [FALLBACK]',
        status: 'MERGED',
        detail: `Merged incoming report into ${match.id} via matching location "${item.location}".`
      });
    } else {
      const created = buildIncidentCard({
        item,
        id: `INC-${Math.floor(9100 + Math.random() * 850 + idx)}`,
        timestamp: nowStr,
        engine: 'HEURISTIC_FALLBACK',
        dedupeStatus: 'NEW',
        dedupeDetail: `Verified unique location "${item.location}". Created standalone incident.`
      });
      newCreated.push(created);
    }
  });

  // Stages 4 & 5 are embedded in buildIncidentCard for newly created incidents
  onStageUpdate?.(4, 'Planner (Advisory-Only)');
  onStageUpdate?.(5, 'Auditor (Safety Gate)');

  return {
    updatedExisting: workingPool,
    newlyCreated: newCreated
  };
}

function buildIncidentCard({ item, id, timestamp, engine, dedupeStatus, dedupeDetail }) {
  // Stage 4: Planner (Advisory-Only ranked suggestions)
  const recommended_teams = [];
  const recommended_resources = [];

  if (item.prank_likelihood >= 0.6) {
    recommended_teams.push('1. No Field Team Suggested (Operator Prank Rejection Recommended)');
  } else {
    if (item.resources_needed.some((r) => /boat/i.test(r))) {
      recommended_teams.push('1. NDRF / SDRF Swift-Water Boat Unit');
      recommended_resources.push('1. Inflatable Motor Rescue Boat + Life Jackets');
    }
    if (item.resources_needed.some((r) => /electrical|power/i.test(r))) {
      recommended_teams.push(`${recommended_teams.length + 1}. State Electricity Grid Emergency Isolation Squad`);
      recommended_resources.push(`${recommended_resources.length + 1}. Feeder Cut-off & High-Voltage Barricade Kit`);
    }
    if (item.resources_needed.some((r) => /ambulance|medical/i.test(r))) {
      recommended_teams.push(`${recommended_teams.length + 1}. ALS Ambulance & Mobile Paramedic Unit`);
      recommended_resources.push(`${recommended_resources.length + 1}. Emergency Trauma / Obstetric Transport Kit`);
    }
    if (item.resources_needed.some((r) => /tree|road/i.test(r))) {
      recommended_teams.push(`${recommended_teams.length + 1}. Municipal Disaster Tree-Cutting & Crane Squad`);
      recommended_resources.push(`${recommended_resources.length + 1}. Chainsaws & Heavy Tow Winch`);
    }
    if (item.resources_needed.some((r) => /water|ration/i.test(r))) {
      recommended_teams.push(`${recommended_teams.length + 1}. Civil Defence Relief Distribution Van`);
      recommended_resources.push(`${recommended_resources.length + 1}. Potable Water Pouches & Dry Ration Packs`);
    }
    if (recommended_teams.length === 0) {
      recommended_teams.push('1. Local Police Station QRT (Verification & Reconnaissance)');
      recommended_resources.push('1. Portable VHF Radio & First-Aid Kit');
    }
  }

  // Stage 5: Auditor
  const audit_flags = [];
  if (!item.location) audit_flags.push('MISSING_LOCATION');
  if (item.confidence < 0.72) audit_flags.push('LOW_CONFIDENCE');
  if (item.prank_likelihood >= 0.55) audit_flags.push('SUSPECTED_PRANK');
  if ((item.urgency === 'Critical' || item.urgency === 'High') && !item.location) {
    audit_flags.push('HIGH_STAKES_UNVERIFIED');
  }

  const needs_verification = audit_flags.length > 0;
  const audit_summary = needs_verification
    ? `Audit flagged ${audit_flags.join(', ')}. Operator verification required before any dispatch authorization.`
    : `Passed all 5 pipeline checks (${Math.round(item.confidence * 100)}% confidence). Ready for operator dispatch approval.`;

  const tag = engine === 'HEURISTIC_FALLBACK' ? ' [FALLBACK]' : '';

  return {
    id,
    timestamp,
    status: 'pending',
    engine,
    language: item.language,
    location: item.location,
    location_evidence: item.location_evidence || null,
    people_count: item.people_count,
    injuries: item.injuries,
    normalized_summary: item.normalized_summary,
    urgency: item.urgency,
    urgency_reason: item.urgency_reason,
    confidence: item.confidence,
    prank_likelihood: item.prank_likelihood,
    merged_count: 1,
    merged_reports: [
      {
        timestamp,
        text: item.raw_text,
        language: item.language
      }
    ],
    recommended_teams,
    recommended_resources,
    advisory_note: !item.location
      ? 'HOLD DISPATCH — Obtain verified landmark/GPS via callback before mobilizing suggested teams.'
      : 'Advisory deployment sequence ranked by life-safety priority. Human command sign-off required.',
    needs_verification,
    audit_flags,
    audit_summary,
    agent_trace: [
      {
        agent: `extractor-v1.4.2${tag}`,
        status: item.location ? 'OK' : 'WARN',
        detail: `lang="${item.language}", loc=${item.location ? `"${item.location}"` : 'null'}, people=${item.people_count ?? 'null'}, conf=${item.confidence.toFixed(2)}`
      },
      {
        agent: `prioritizer-v2.1.0${tag}`,
        status: 'OK',
        detail: `Urgency=${item.urgency} — ${item.urgency_reason}`
      },
      {
        agent: `deduper-v1.3.0${tag}`,
        status: dedupeStatus,
        detail: dedupeDetail
      },
      {
        agent: `planner-v1.2.1${tag}`,
        status: 'ADVISORY',
        detail: `Generated ${recommended_teams.length} ranked team suggestion(s). Auto-dispatch strictly disabled.`
      },
      {
        agent: `auditor-v1.5.0${tag}`,
        status: needs_verification ? 'FLAGGED' : 'PASS',
        detail: audit_summary
      }
    ]
  };
}

// ============================================================================
// 5. MAIN CONTROL ROOM APPLICATION COMPONENT
// ============================================================================
export default function App() {
  const [incidents, setIncidents] = useState(INITIAL_INCIDENTS);
  const [rawInput, setRawInput] = useState('');
  const [simulateOutage, setSimulateOutage] = useState(false);
  const [pipelineEngineStatus, setPipelineEngineStatus] = useState('GEMINI_ONLINE'); // 'GEMINI_ONLINE' | 'FALLBACK_ACTIVE'

  // Live 5-Stage Pipeline Execution Telemetry
  const [isProcessing, setIsProcessing] = useState(false);
  const [activePipelineStage, setActivePipelineStage] = useState(0); // 0 = idle, 1..5 = running stage
  const [stageMessage, setStageMessage] = useState('');
  const [bannerAlert, setBannerAlert] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);

  // Filters & Search
  const [activeFilter, setActiveFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Drawers & Modals
  const [showRegistryModal, setShowRegistryModal] = useState(false);
  const [selectedAgentTab, setSelectedAgentTab] = useState('extractor');
  const [expandedTraceIds, setExpandedTraceIds] = useState({});
  const [expandedMergedIds, setExpandedMergedIds] = useState({});
  const [editingIncident, setEditingIncident] = useState(null);

  // Live IST Clock
  const [clockTime, setClockTime] = useState(() =>
    new Date().toLocaleTimeString('en-IN', { hour12: false })
  );

  useEffect(() => {
    const t = setInterval(() => {
      setClockTime(new Date().toLocaleTimeString('en-IN', { hour12: false }));
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3400);
  };

  // Parse bulk or single messages
  const parseInputMessages = (text) => {
    const trimmed = text.trim();
    if (!trimmed) return [];
    if (trimmed.includes('---')) {
      return trimmed
        .split(/\n?---+\n?/)
        .map((m) => m.trim())
        .filter(Boolean);
    }
    return trimmed
      .split(/\r?\n/)
      .map((m) => m.trim())
      .filter(Boolean);
  };

  // Fetch with exponential backoff
  const fetchWithRetry = async (url, options, maxRetries = 2) => {
    let delay = 800;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const res = await fetch(url, options);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return await res.json();
      } catch (err) {
        if (attempt === maxRetries) throw err;
        await new Promise((r) => setTimeout(r, delay));
        delay *= 2;
      }
    }
  };

  // Execute 5-Stage Multi-Agent Pipeline (Gemini primary + Deterministic Heuristic Fallback)
  const handleRunPipeline = async () => {
    const messages = parseInputMessages(rawInput);
    if (messages.length === 0) {
      setBannerAlert({
        type: 'error',
        text: 'Enter at least one citizen message or select a preset test scenario.'
      });
      return;
    }

    setBannerAlert(null);
    setIsProcessing(true);
    setActivePipelineStage(1);
    setStageMessage(`Stage 1/5 (${AGENT_REGISTRY.extractor.id}): Parsing ${messages.length} raw message(s)...`);

    // Helper to execute fallback cleanly
    const executeFallback = (reasonNote) => {
      setPipelineEngineStatus('FALLBACK_ACTIVE');
      const result = runHeuristicFallbackPipeline(messages, incidents, (stage, label) => {
        setActivePipelineStage(stage);
        setStageMessage(`Stage ${stage}/5 [Fallback]: ${label}...`);
      });

      setIncidents([...result.newlyCreated, ...result.updatedExisting]);
      setRawInput('');
      setBannerAlert({
        type: 'warning',
        text: `${reasonNote} — Switched seamlessly to Deterministic Heuristic Fallback Engine (all 5 stages executed locally).`
      });
      showToast(`Fallback Engine triaged ${messages.length} message(s) safely`);
    };

    // If operator enabled "Simulate API Outage", jump straight to fallback
    if (simulateOutage) {
      await new Promise((r) => setTimeout(r, 350));
      executeFallback('Simulated API Outage Active');
      setIsProcessing(false);
      setActivePipelineStage(0);
      setStageMessage('');
      return;
    }

    try {
      // Build active incident context for Stage 3 Deduper
      const activeContext = incidents
        .filter((i) => i.status !== 'rejected')
        .slice(0, 12)
        .map(
          (i) =>
            `ID=${i.id} | Location=${i.location ? `"${i.location}"` : 'null'} | Urgency=${i.urgency} | Summary="${i.normalized_summary}"`
        )
        .join('\n');

      const composedSystemPrompt = `You are executing a 5-stage Multi-Agent Disaster Control Room Triage Pipeline in exact sequence:
1. ${AGENT_REGISTRY.extractor.id}: ${AGENT_REGISTRY.extractor.systemPrompt}
2. ${AGENT_REGISTRY.prioritizer.id}: ${AGENT_REGISTRY.prioritizer.systemPrompt}
3. ${AGENT_REGISTRY.deduper.id}: ${AGENT_REGISTRY.deduper.systemPrompt}
4. ${AGENT_REGISTRY.planner.id}: ${AGENT_REGISTRY.planner.systemPrompt}
5. ${AGENT_REGISTRY.auditor.id}: ${AGENT_REGISTRY.auditor.systemPrompt}

CRITICAL RULES TO ENFORCE:
- NEVER invent a location. If no explicit landmark/street/locality is present, "location" MUST be null and "location_evidence" MUST be null.
- NEVER merge reports when "location" is null or location evidence is missing. Set "dedupe_decision" to "DEDUPE_SKIPPED: Missing location evidence" and "merge_target_id" to null.
- ONLY set "merge_target_id" to an existing incident ID below (or "BATCH_PREV" if matching an earlier message in this exact batch that has a concrete location) when BOTH have matching concrete location evidence.
- Planner outputs are ADVISORY SUGGESTIONS ONLY—never state that teams were auto-dispatched.

Existing Active Control Room Incidents:
${activeContext || 'None'}`;

      // Visual stage progression while Gemini executes the structured multi-agent pass
      const stageTimer = setInterval(() => {
        setActivePipelineStage((prev) => {
          const next = prev < 5 ? prev + 1 : 5;
          const names = [
            '',
            `Stage 1/5 (${AGENT_REGISTRY.extractor.id}): Extracting entities & location evidence...`,
            `Stage 2/5 (${AGENT_REGISTRY.prioritizer.id}): Scoring life-safety urgency...`,
            `Stage 3/5 (${AGENT_REGISTRY.deduper.id}): Checking location-gated deduplication...`,
            `Stage 4/5 (${AGENT_REGISTRY.planner.id}): Ranking advisory teams & resources...`,
            `Stage 5/5 (${AGENT_REGISTRY.auditor.id}): Auditing safety & verification gates...`
          ];
          setStageMessage(names[next]);
          return next;
        });
      }, 650);

      const payload = {
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Process these ${messages.length} incoming citizen message(s) through all 5 pipeline stages in order:\n\n${messages
                  .map((m, i) => `[MSG ${i + 1}]: ${m}`)
                  .join('\n')}`
              }
            ]
          }
        ],
        systemInstruction: {
          parts: [{ text: composedSystemPrompt }]
        },
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                raw_text: { type: 'STRING' },
                language: { type: 'STRING' },
                location: { type: 'STRING', nullable: true },
                location_evidence: { type: 'STRING', nullable: true },
                people_count: { type: 'INTEGER', nullable: true },
                injuries: { type: 'STRING' },
                resources_needed: { type: 'ARRAY', items: { type: 'STRING' } },
                confidence: { type: 'NUMBER' },
                prank_likelihood: { type: 'NUMBER' },
                normalized_summary: { type: 'STRING' },
                urgency: { type: 'STRING', enum: ['Critical', 'High', 'Medium', 'Low'] },
                urgency_reason: { type: 'STRING' },
                merge_target_id: { type: 'STRING', nullable: true },
                dedupe_decision: { type: 'STRING' },
                dedupe_rationale: { type: 'STRING' },
                recommended_teams: { type: 'ARRAY', items: { type: 'STRING' } },
                recommended_resources: { type: 'ARRAY', items: { type: 'STRING' } },
                advisory_note: { type: 'STRING' },
                needs_verification: { type: 'BOOLEAN' },
                audit_flags: { type: 'ARRAY', items: { type: 'STRING' } },
                audit_summary: { type: 'STRING' }
              },
              required: [
                'raw_text',
                'language',
                'location',
                'location_evidence',
                'people_count',
                'injuries',
                'resources_needed',
                'confidence',
                'prank_likelihood',
                'normalized_summary',
                'urgency',
                'urgency_reason',
                'merge_target_id',
                'dedupe_decision',
                'dedupe_rationale',
                'recommended_teams',
                'recommended_resources',
                'advisory_note',
                'needs_verification',
                'audit_flags',
                'audit_summary'
              ]
            }
          }
        }
      };

      const apiKey = '';
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${apiKey}`;

      let responseJson;
      try {
        responseJson = await fetchWithRetry(apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      } finally {
        clearInterval(stageTimer);
      }

      const rawTextResponse = responseJson?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawTextResponse) {
        throw new Error('Empty payload returned from Gemini API');
      }

      const agentOutputs = JSON.parse(rawTextResponse);
      if (!Array.isArray(agentOutputs) || agentOutputs.length === 0) {
        throw new Error('Malformed JSON array from Gemini API');
      }

      setPipelineEngineStatus('GEMINI_ONLINE');
      const nowStr = new Date().toLocaleTimeString('en-IN', { hour12: false });

      // Apply deterministic client-side safety guardrails on top of Gemini's 5-stage outputs
      const workingExisting = incidents.map((inc) => ({
        ...inc,
        merged_reports: [...inc.merged_reports],
        agent_trace: [...inc.agent_trace]
      }));
      const newlyCreated = [];

      agentOutputs.forEach((out, idx) => {
        const cleanLoc =
          out.location &&
          out.location.trim() !== '' &&
          out.location.trim().toLowerCase() !== 'null' &&
          out.location.trim().toLowerCase() !== 'unknown'
            ? out.location.trim()
            : null;

        const conf = typeof out.confidence === 'number' ? Math.min(1, Math.max(0, out.confidence)) : 0.7;
        const prank = typeof out.prank_likelihood === 'number' ? Math.min(1, Math.max(0, out.prank_likelihood)) : 0.05;
        const rawMsg = out.raw_text || messages[idx] || '';

        // Enforce Deduper Invariant: NEVER merge when cleanLoc is null
        let targetIncident = null;
        if (cleanLoc !== null && out.merge_target_id) {
          const allCandidates = [...workingExisting, ...newlyCreated].filter(
            (c) => c.status !== 'rejected' && c.location !== null
          );
          targetIncident =
            allCandidates.find((c) => c.id === out.merge_target_id) ||
            allCandidates.find((c) => {
              const k1 = normalizeLocKey(c.location);
              const k2 = normalizeLocKey(cleanLoc);
              return k1 && k2 && (k1 === k2 || k1.includes(k2) || k2.includes(k1));
            });
        }

        if (targetIncident && cleanLoc !== null) {
          targetIncident.merged_count += 1;
          targetIncident.merged_reports.push({
            timestamp: nowStr,
            text: rawMsg,
            language: out.language || 'Mixed'
          });
          if (typeof out.people_count === 'number') {
            targetIncident.people_count = Math.max(targetIncident.people_count || 0, out.people_count);
          }
          if (URGENCY_WEIGHT[out.urgency] > URGENCY_WEIGHT[targetIncident.urgency]) {
            targetIncident.urgency = out.urgency;
            targetIncident.urgency_reason = out.urgency_reason;
          }
          targetIncident.needs_verification = true;
          if (!targetIncident.audit_flags.includes('MERGED_REPORT_REVIEW')) {
            targetIncident.audit_flags = [...targetIncident.audit_flags, 'MERGED_REPORT_REVIEW'];
          }
          targetIncident.audit_summary = `Merged ${targetIncident.merged_count} reports with matching location evidence (${targetIncident.location}). Human review required.`;
          targetIncident.agent_trace.push({
            agent: AGENT_REGISTRY.deduper.id,
            status: 'MERGED',
            detail: `Merged report into ${targetIncident.id} on verified location "${cleanLoc}". ${out.dedupe_rationale || ''}`
          });
        } else {
          // Enforce Auditor flags
          const flags = new Set(Array.isArray(out.audit_flags) ? out.audit_flags : []);
          if (cleanLoc === null) flags.add('MISSING_LOCATION');
          if (conf < 0.72) flags.add('LOW_CONFIDENCE');
          if (prank >= 0.55) flags.add('SUSPECTED_PRANK');
          if ((out.urgency === 'Critical' || out.urgency === 'High') && cleanLoc === null) {
            flags.add('HIGH_STAKES_UNVERIFIED');
          }

          const finalFlags = Array.from(flags);
          const needsVerif = Boolean(out.needs_verification) || finalFlags.length > 0;
          const dedupeLog =
            cleanLoc === null
              ? 'DEDUPE_SKIPPED: Missing location evidence (invariant enforced).'
              : out.dedupe_rationale || `Verified unique incident at "${cleanLoc}".`;

          const card = {
            id: `INC-${Math.floor(9100 + Math.random() * 850 + idx)}`,
            timestamp: nowStr,
            status: 'pending',
            engine: 'GEMINI_MULTI_AGENT',
            language: out.language || 'Mixed',
            location: cleanLoc,
            location_evidence: cleanLoc ? out.location_evidence || cleanLoc : null,
            people_count: typeof out.people_count === 'number' ? out.people_count : null,
            injuries: out.injuries || 'None reported',
            normalized_summary: out.normalized_summary || rawMsg,
            urgency: ['Critical', 'High', 'Medium', 'Low'].includes(out.urgency) ? out.urgency : 'Medium',
            urgency_reason: out.urgency_reason || 'Evaluated by Prioritizer Agent.',
            confidence: conf,
            prank_likelihood: prank,
            merged_count: 1,
            merged_reports: [
              {
                timestamp: nowStr,
                text: rawMsg,
                language: out.language || 'Mixed'
              }
            ],
            recommended_teams:
              Array.isArray(out.recommended_teams) && out.recommended_teams.length > 0
                ? out.recommended_teams
                : ['1. Local Zonal QRT (Field Verification Advisory)'],
            recommended_resources: Array.isArray(out.recommended_resources) ? out.recommended_resources : [],
            advisory_note:
              out.advisory_note ||
              'Advisory deployment plan only. Operator approval required before mobilizing resources.',
            needs_verification: needsVerif,
            audit_flags: finalFlags,
            audit_summary:
              out.audit_summary ||
              (needsVerif
                ? `Flagged (${finalFlags.join(', ')}) — Human operator review required.`
                : 'Passed 5-stage audit checks. Awaiting operator dispatch approval.'),
            agent_trace: [
              {
                agent: AGENT_REGISTRY.extractor.id,
                status: cleanLoc ? 'OK' : 'WARN',
                detail: `lang="${out.language}", loc=${cleanLoc ? `"${cleanLoc}"` : 'null'}, people=${out.people_count ?? 'null'}, conf=${conf.toFixed(2)}`
              },
              {
                agent: AGENT_REGISTRY.prioritizer.id,
                status: 'OK',
                detail: `Urgency=${out.urgency} — ${out.urgency_reason}`
              },
              {
                agent: AGENT_REGISTRY.deduper.id,
                status: cleanLoc ? 'NEW' : 'SKIPPED',
                detail: dedupeLog
              },
              {
                agent: AGENT_REGISTRY.planner.id,
                status: 'ADVISORY',
                detail: `Ranked ${(out.recommended_teams || []).length} team(s) & ${(out.recommended_resources || []).length} resource(s). No auto-dispatch.`
              },
              {
                agent: AGENT_REGISTRY.auditor.id,
                status: needsVerif ? 'FLAGGED' : 'PASS',
                detail: needsVerif
                  ? `Flags raised: ${finalFlags.join(', ')}`
                  : 'All safety & schema checks passed.'
              }
            ]
          };
          newlyCreated.push(card);
        }
      });

      setIncidents([...newlyCreated, ...workingExisting]);
      setRawInput('');
      showToast(`5-Stage Gemini Pipeline processed ${messages.length} message(s)`);
    } catch (err) {
      // Graceful fallback if Gemini API fails, times out, or returns invalid JSON
      executeFallback(`Gemini API Unavailable (${err.message})`);
    } finally {
      setIsProcessing(false);
      setActivePipelineStage(0);
      setStageMessage('');
    }
  };

  // Human-in-the-loop actions
  const handleApproveIncident = (id) => {
    setIncidents((prev) =>
      prev.map((inc) =>
        inc.id === id
          ? {
              ...inc,
              status: 'confirmed',
              needs_verification: false,
              verifiedAt: new Date().toLocaleTimeString('en-IN', { hour12: false })
            }
          : inc
      )
    );
    showToast(`Incident ${id} approved & queued for human command dispatch`);
  };

  const handleRejectIncident = (id) => {
    setIncidents((prev) =>
      prev.map((inc) => (inc.id === id ? { ...inc, status: 'rejected' } : inc))
    );
    showToast(`Incident ${id} rejected as false alarm / prank`);
  };

  const handleRestoreIncident = (id) => {
    setIncidents((prev) =>
      prev.map((inc) => (inc.id === id ? { ...inc, status: 'pending' } : inc))
    );
    showToast(`Incident ${id} restored to active queue`);
  };

  const handleOpenEdit = (inc) => {
    setEditingIncident({
      ...inc,
      locationInput: inc.location || '',
      peopleInput: inc.people_count !== null ? String(inc.people_count) : '',
      injuriesInput: inc.injuries || 'None reported',
      urgencyInput: inc.urgency,
      teamsInput: inc.recommended_teams.join('\n'),
      resourcesInput: inc.recommended_resources.join('\n'),
      reasonInput: inc.urgency_reason
    });
  };

  const handleSaveEdit = (e) => {
    e.preventDefault();
    if (!editingIncident) return;

    const cleanLoc = editingIncident.locationInput.trim() || null;
    const parsedPeople =
      editingIncident.peopleInput.trim() !== '' && !isNaN(Number(editingIncident.peopleInput))
        ? parseInt(editingIncident.peopleInput, 10)
        : null;
    const updatedTeams = editingIncident.teamsInput
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const updatedResources = editingIncident.resourcesInput
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    setIncidents((prev) =>
      prev.map((inc) =>
        inc.id === editingIncident.id
          ? {
              ...inc,
              location: cleanLoc,
              location_evidence: cleanLoc ? 'Operator Verified Entry' : null,
              people_count: parsedPeople,
              injuries: editingIncident.injuriesInput.trim() || 'None reported',
              urgency: editingIncident.urgencyInput,
              urgency_reason: editingIncident.reasonInput.trim() || inc.urgency_reason,
              recommended_teams: updatedTeams.length > 0 ? updatedTeams : inc.recommended_teams,
              recommended_resources: updatedResources,
              needs_verification: false,
              audit_flags: [],
              status: 'confirmed',
              verifiedAt: new Date().toLocaleTimeString('en-IN', { hour12: false }),
              agent_trace: [
                ...inc.agent_trace,
                {
                  agent: 'human-operator-override',
                  status: 'VERIFIED',
                  detail: `Operator manually verified fields (loc=${cleanLoc || 'null'}, urgency=${editingIncident.urgencyInput}) and approved advisory plan.`
                }
              ]
            }
          : inc
      )
    );

    showToast(`Incident ${editingIncident.id} updated & approved`);
    setEditingIncident(null);
  };

  // KPI Metrics
  const kpis = useMemo(() => {
    const active = incidents.filter((i) => i.status !== 'rejected');
    return {
      total: incidents.length,
      critical: active.filter((i) => i.urgency === 'Critical').length,
      needsVerification: active.filter((i) => i.needs_verification && i.status === 'pending').length,
      merged: active.filter((i) => i.merged_count > 1).length,
      confirmed: incidents.filter((i) => i.status === 'confirmed').length,
      rejected: incidents.filter((i) => i.status === 'rejected').length
    };
  }, [incidents]);

  // Ranked & Filtered Queue
  const displayedIncidents = useMemo(() => {
    return incidents
      .filter((inc) => {
        if (activeFilter === 'All') return inc.status !== 'rejected';
        if (activeFilter === 'Needs Verification') return inc.status === 'pending' && inc.needs_verification;
        if (activeFilter === 'Verified / Ready') return inc.status === 'confirmed';
        if (activeFilter === 'Merged Incidents') return inc.status !== 'rejected' && inc.merged_count > 1;
        if (activeFilter === 'Rejected') return inc.status === 'rejected';
        return true;
      })
      .filter((inc) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
          inc.id.toLowerCase().includes(q) ||
          (inc.location && inc.location.toLowerCase().includes(q)) ||
          inc.normalized_summary.toLowerCase().includes(q) ||
          inc.merged_reports.some((r) => r.text.toLowerCase().includes(q)) ||
          inc.recommended_teams.some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const diff = (URGENCY_WEIGHT[b.urgency] || 0) - (URGENCY_WEIGHT[a.urgency] || 0);
        if (diff !== 0) return diff;
        if (a.status === 'pending' && b.status === 'confirmed') return -1;
        if (a.status === 'confirmed' && b.status === 'pending') return 1;
        return 0;
      });
  }, [incidents, activeFilter, searchQuery]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans flex flex-col selection:bg-cyan-500/30">
      {/* Toast Feedback */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 bg-slate-900 border border-cyan-500/60 text-cyan-200 px-4 py-3 rounded-lg shadow-2xl">
          <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
          <span className="text-xs sm:text-sm font-medium">{toastMsg}</span>
        </div>
      )}

      {/* =====================================================================
          TOP COMMAND BAR
         ===================================================================== */}
      <header className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 lg:px-6 py-3 shadow-xl">
        <div className="max-w-[1640px] mx-auto flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Brand & Pipeline Engine Health */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-red-500/15 border border-red-500/40 flex items-center justify-center relative shrink-0">
                <Radio className="w-5 h-5 text-red-400" />
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-red-500" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-sm sm:text-base font-bold tracking-tight text-white uppercase">
                    SEOC Multi-Agent Disaster Triage Command
                  </h1>
                  {/* Engine Status Pill */}
                  {simulateOutage || pipelineEngineStatus === 'FALLBACK_ACTIVE' ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/50">
                      <WifiOff className="w-3 h-3" /> FALLBACK MODE ACTIVE
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
                      <Wifi className="w-3 h-3" /> GEMINI MULTI-AGENT ONLINE
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  5-Stage Pipeline: Extractor → Prioritizer → Deduper → Planner (Advisory Only) → Auditor
                </p>
              </div>
            </div>

            {/* Operational Controls: Outage Toggle + Prompt Inspector + Clock */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !simulateOutage;
                  setSimulateOutage(next);
                  setPipelineEngineStatus(next ? 'FALLBACK_ACTIVE' : 'GEMINI_ONLINE');
                  showToast(
                    next
                      ? 'Simulated API Outage ON — Deterministic Heuristic Fallback engaged'
                      : 'Simulated API Outage OFF — Gemini Multi-Agent Pipeline restored'
                  );
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-1.5 transition ${
                  simulateOutage
                    ? 'bg-amber-500/20 text-amber-200 border-amber-500/60'
                    : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-600'
                }`}
                title="Toggle simulated API failure to verify graceful heuristic fallback"
              >
                <Cpu className="w-3.5 h-3.5 text-amber-400" />
                <span>{simulateOutage ? 'Outage Sim: ON' : 'Simulate API Outage'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowRegistryModal(true)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 flex items-center gap-1.5 transition"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Inspect Agent Prompts &amp; Versions</span>
              </button>

              <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 px-2.5 py-1.5 rounded-lg font-mono text-xs text-cyan-300">
                <Clock className="w-3.5 h-3.5 text-cyan-400" />
                <span>{clockTime} IST</span>
              </div>
            </div>
          </div>

          {/* Live Incident KPI Counters */}
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            <div className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between">
              <span className="text-[10px] uppercase font-semibold text-slate-400">Incidents</span>
              <span className="text-sm font-bold font-mono text-white ml-2">{kpis.total}</span>
            </div>
            <div className="bg-red-950/30 border border-red-500/40 rounded-lg px-2.5 py-1.5 flex items-center justify-between">
              <span className="text-[10px] uppercase font-semibold text-red-300">Critical</span>
              <span className="text-sm font-bold font-mono text-red-400 ml-2">{kpis.critical}</span>
            </div>
            <button
              type="button"
              onClick={() => setActiveFilter('Needs Verification')}
              className="bg-amber-950/30 hover:bg-amber-900/40 border border-amber-500/45 rounded-lg px-2.5 py-1.5 flex items-center justify-between transition"
            >
              <span className="text-[10px] uppercase font-semibold text-amber-300">Verify</span>
              <span className="text-sm font-bold font-mono text-amber-400 ml-2">{kpis.needsVerification}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('Merged Incidents')}
              className="bg-purple-950/30 hover:bg-purple-900/40 border border-purple-500/45 rounded-lg px-2.5 py-1.5 flex items-center justify-between transition"
            >
              <span className="text-[10px] uppercase font-semibold text-purple-300">Merged</span>
              <span className="text-sm font-bold font-mono text-purple-300 ml-2">{kpis.merged}</span>
            </button>
            <div className="bg-emerald-950/30 border border-emerald-500/40 rounded-lg px-2.5 py-1.5 flex items-center justify-between">
              <span className="text-[10px] uppercase font-semibold text-emerald-300">Approved</span>
              <span className="text-sm font-bold font-mono text-emerald-400 ml-2">{kpis.confirmed}</span>
            </div>
          </div>
        </div>
      </header>

      {/* =====================================================================
          MAIN WORKSPACE: LEFT INGESTION & PIPELINE | RIGHT ACTION QUEUE
         ===================================================================== */}
      <main className="flex-1 max-w-[1640px] w-full mx-auto p-4 lg:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (4 cols): Ingestion + Live 5-Stage Pipeline Telemetry */}
        <section className="lg:col-span-4 space-y-4 lg:sticky lg:top-24">
          {/* Live 5-Stage Pipeline Execution Stepper */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-cyan-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                  5-Stage Multi-Agent Pipeline
                </h2>
              </div>
              <span className="text-[10px] font-mono text-slate-400">
                {isProcessing ? 'EXECUTING' : 'READY'}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {Object.values(AGENT_REGISTRY).map((agent) => {
                const isCurrent = isProcessing && activePipelineStage === agent.stage;
                const isDone = isProcessing && activePipelineStage > agent.stage;
                return (
                  <div
                    key={agent.id}
                    className={`p-2 rounded-lg border text-center transition-all ${
                      isCurrent
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.25)]'
                        : isDone
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    <div className="text-[10px] font-mono font-bold">
                      {isDone ? '✓' : `0${agent.stage}`}
                    </div>
                    <div className="text-[11px] font-semibold truncate mt-0.5">
                      {agent.name.replace(' Agent', '')}
                    </div>
                    <div className="text-[9px] font-mono opacity-75 truncate">{agent.version}</div>
                  </div>
                );
              })}
            </div>

            {stageMessage && (
              <div className="mt-3 text-[11px] font-mono text-cyan-300 bg-slate-950 border border-cyan-500/30 rounded px-2.5 py-1.5 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="truncate">{stageMessage}</span>
              </div>
            )}
          </div>

          {/* Citizen Message Ingestion Card */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-xl overflow-hidden">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-cyan-400" />
                <h2 className="font-bold text-xs uppercase tracking-wider text-slate-100">
                  Citizen Message Intake
                </h2>
              </div>
              <span className="text-[10px] font-mono text-slate-400 bg-slate-950 px-2 py-0.5 rounded border border-slate-800">
                SINGLE OR BULK
              </span>
            </div>

            <div className="p-4 space-y-4">
              {/* Preset Scenario Buttons */}
              <div className="space-y-2">
                <span className="block text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                  Test Multi-Agent Scenarios
                </span>
                <div className="space-y-1.5">
                  {TEST_SCENARIO_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={isProcessing}
                      onClick={() => {
                        setRawInput(preset.messages.join('\n'));
                        setBannerAlert(null);
                        showToast(`Loaded: ${preset.label}`);
                      }}
                      className="w-full text-left p-2.5 rounded-lg bg-slate-950/90 hover:bg-slate-800/90 border border-slate-800 hover:border-cyan-500/40 transition group"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-cyan-300 group-hover:text-cyan-200">
                          {preset.label}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500 group-hover:text-cyan-400">
                          LOAD ({preset.messages.length}) →
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                        {preset.description}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Raw Input Textarea */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="raw-msg-box" className="text-xs font-semibold text-slate-300">
                    Raw Messages (1 per line or <code className="text-cyan-400">---</code>)
                  </label>
                  {rawInput.trim() && (
                    <button
                      type="button"
                      onClick={() => setRawInput('')}
                      className="text-xs text-slate-400 hover:text-slate-200 flex items-center gap-1"
                    >
                      <X className="w-3 h-3" /> Clear
                    </button>
                  )}
                </div>
                <textarea
                  id="raw-msg-box"
                  rows={7}
                  value={rawInput}
                  onChange={(e) => setRawInput(e.target.value)}
                  placeholder={`Paste raw Hindi, Romanized Bengali, or English distress texts...\n\nExample:\nHowrah station subway road pe 4 log chhat pe phanse hain boat bhejo\nPlz help water entering house very fast 3 people stuck`}
                  className="w-full bg-slate-950 border border-slate-700/80 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 rounded-lg p-3 text-xs sm:text-sm text-slate-100 placeholder-slate-500 font-mono leading-relaxed resize-y"
                />
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    Queued batch:{' '}
                    <strong className="text-slate-200 font-mono">
                      {parseInputMessages(rawInput).length}
                    </strong>{' '}
                    message(s)
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">NO AUTO-DISPATCH</span>
                </div>
              </div>

              {/* Alert Banner */}
              {bannerAlert && (
                <div
                  className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                    bannerAlert.type === 'error'
                      ? 'bg-red-950/50 border-red-500/50 text-red-200'
                      : 'bg-amber-950/50 border-amber-500/50 text-amber-200'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{bannerAlert.text}</span>
                </div>
              )}

              {/* Run Pipeline CTA */}
              <button
                type="button"
                onClick={handleRunPipeline}
                disabled={isProcessing || !rawInput.trim()}
                className="w-full py-3 px-4 rounded-lg font-bold text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center gap-2 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white shadow-lg border border-cyan-400/30 transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Running 5-Stage Pipeline...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>Run 5-Stage Triage Pipeline</span>
                  </>
                )}
              </button>

              {/* Reset / Clear Queue Controls */}
              <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
                <button
                  type="button"
                  onClick={() => {
                    setIncidents(INITIAL_INCIDENTS);
                    setActiveFilter('All');
                    setBannerAlert(null);
                    showToast('Restored initial control room drill incidents');
                  }}
                  className="inline-flex items-center gap-1 hover:text-slate-200 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset Drill Data
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIncidents([]);
                    showToast('Cleared action queue');
                  }}
                  className="inline-flex items-center gap-1 text-red-400/80 hover:text-red-300 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Clear Queue
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN (8 cols): Ranked & Verifiable Action Queue */}
        <section className="lg:col-span-8 space-y-4">
          {/* Filter Tabs & Search */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 shadow-lg">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'All', label: 'All Active', count: incidents.filter((i) => i.status !== 'rejected').length },
                  {
                    id: 'Needs Verification',
                    label: 'Needs Verification',
                    count: kpis.needsVerification,
                    warn: true
                  },
                  { id: 'Verified / Ready', label: 'Verified / Ready', count: kpis.confirmed },
                  { id: 'Merged Incidents', label: 'Merged Incidents', count: kpis.merged },
                  { id: 'Rejected', label: 'Rejected', count: kpis.rejected }
                ].map((tab) => {
                  const active = activeFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition ${
                        active
                          ? tab.warn
                            ? 'bg-amber-500/20 text-amber-200 border-amber-500/60'
                            : 'bg-cyan-500/20 text-cyan-200 border-cyan-500/50'
                          : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span className="px-1.5 py-0.2 rounded text-[11px] font-mono bg-slate-950/70 text-slate-200">
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full md:w-64 shrink-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search ID, location, NDRF, boat..."
                  className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-lg pl-9 pr-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Incident Cards List */}
          {displayedIncidents.length === 0 ? (
            <div className="bg-slate-900/60 border border-slate-800 border-dashed rounded-xl p-12 text-center">
              <ShieldCheck className="w-10 h-10 text-slate-600 mx-auto mb-3" />
              <h3 className="text-base font-semibold text-slate-300">No incidents match this filter</h3>
              <p className="text-xs text-slate-500 mt-1">
                Switch filter tabs or run new citizen messages through the 5-stage pipeline.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {displayedIncidents.map((inc) => {
                const theme = URGENCY_THEME[inc.urgency] || URGENCY_THEME.Medium;
                const confPct = Math.round(inc.confidence * 100);
                const isConfirmed = inc.status === 'confirmed';
                const isRejected = inc.status === 'rejected';
                const traceOpen = !!expandedTraceIds[inc.id];
                const mergedOpen = !!expandedMergedIds[inc.id];

                return (
                  <article
                    key={inc.id}
                    className={`bg-slate-900 border rounded-xl shadow-xl overflow-hidden transition-all ${
                      isRejected
                        ? 'opacity-65 border-slate-800 border-l-4 border-l-slate-600'
                        : isConfirmed
                        ? 'border-emerald-500/40 border-l-4 border-l-emerald-500'
                        : theme.cardBorder
                    }`}
                  >
                    {/* Auditor Verification Banner */}
                    {inc.needs_verification && inc.status === 'pending' && (
                      <div className="bg-amber-500/15 border-b border-amber-500/35 px-4 py-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                          <span className="font-bold text-amber-300 uppercase">Auditor Flag:</span>
                          {inc.audit_flags.map((flag) => (
                            <span
                              key={flag}
                              className="px-2 py-0.5 rounded font-mono text-[10px] font-bold bg-amber-500/25 text-amber-100 border border-amber-500/50"
                            >
                              {flag}
                            </span>
                          ))}
                        </div>
                        <span className="text-[11px] font-mono text-amber-200">
                          Human Verification Required
                        </span>
                      </div>
                    )}

                    {/* Approved Banner */}
                    {isConfirmed && (
                      <div className="bg-emerald-500/15 border-b border-emerald-500/30 px-4 py-1.5 flex items-center justify-between text-xs text-emerald-300">
                        <span className="flex items-center gap-1.5 font-bold">
                          <ShieldCheck className="w-4 h-4 text-emerald-400" />
                          OPERATOR VERIFIED &amp; AUTHORIZED FOR DISPATCH
                        </span>
                        {inc.verifiedAt && (
                          <span className="font-mono text-[11px]">Verified {inc.verifiedAt} IST</span>
                        )}
                      </div>
                    )}

                    <div className="p-4 sm:p-5 space-y-4">
                      {/* Header Badges Row */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {/* Urgency */}
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-extrabold uppercase tracking-wider border ${theme.badge}`}
                          >
                            <span className={`w-2 h-2 rounded-full ${theme.dot}`} />
                            {inc.urgency}
                          </span>

                          {/* Incident ID */}
                          <span className="font-mono text-xs font-bold text-slate-200 bg-slate-950 px-2 py-1 rounded border border-slate-800">
                            {inc.id}
                          </span>

                          {/* Confidence */}
                          <span
                            className={`px-2 py-1 rounded text-xs font-mono font-semibold border ${
                              confPct >= 80
                                ? 'bg-emerald-950/40 text-emerald-300 border-emerald-500/30'
                                : confPct >= 65
                                ? 'bg-amber-950/40 text-amber-300 border-amber-500/30'
                                : 'bg-red-950/40 text-red-300 border-red-500/30'
                            }`}
                          >
                            Conf: {confPct}%
                          </span>

                          {/* Engine Source Badge */}
                          {inc.engine === 'HEURISTIC_FALLBACK' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/40">
                              <WifiOff className="w-3 h-3" /> FALLBACK ENGINE (RULE-BASED)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
                              <Sparkles className="w-3 h-3" /> Gemini 5-Agent
                            </span>
                          )}

                          {/* Merged Count Badge */}
                          {inc.merged_count > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedMergedIds((prev) => ({ ...prev, [inc.id]: !prev[inc.id] }))
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-bold bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 border border-purple-500/50 transition"
                            >
                              <GitMerge className="w-3.5 h-3.5 text-purple-300" />
                              Merged ({inc.merged_count} reports)
                            </button>
                          )}
                        </div>

                        <span className="font-mono text-xs text-slate-400 flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" /> {inc.timestamp}
                        </span>
                      </div>

                      {/* Normalized Summary & Citizen Message(s) */}
                      <div className="space-y-2">
                        <h3 className="text-base font-semibold text-white leading-snug">
                          {inc.normalized_summary}
                        </h3>

                        <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-xs font-mono text-slate-300 break-words">
                              <span className="text-slate-500 mr-1.5">
                                [{inc.merged_reports[0]?.language || inc.language}]:
                              </span>
                              “{inc.merged_reports[0]?.text}”
                            </div>
                            {inc.merged_count > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedMergedIds((prev) => ({ ...prev, [inc.id]: !prev[inc.id] }))
                                }
                                className="text-[11px] font-semibold text-purple-300 hover:text-purple-200 shrink-0 flex items-center gap-1"
                              >
                                {mergedOpen ? 'Hide' : `+${inc.merged_count - 1} more`}
                                {mergedOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                              </button>
                            )}
                          </div>

                          {/* Expandable Merged Citizen Messages */}
                          {mergedOpen && inc.merged_reports.length > 1 && (
                            <div className="pt-2 border-t border-slate-800/90 space-y-1.5">
                              {inc.merged_reports.slice(1).map((rep, i) => (
                                <div key={i} className="text-xs font-mono text-slate-400 pl-2 border-l-2 border-purple-500/50">
                                  <span className="text-slate-500 mr-1.5">
                                    [{rep.timestamp} • {rep.language}]:
                                  </span>
                                  “{rep.text}”
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Prioritizer Explainable Urgency Reason */}
                      <div className="bg-cyan-950/20 border border-cyan-500/30 rounded-lg p-3 flex items-start gap-2.5">
                        <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                        <div className="text-xs leading-relaxed">
                          <span className="font-bold uppercase tracking-wider text-cyan-300 mr-1.5">
                            Prioritizer Rationale ({AGENT_REGISTRY.prioritizer.version}):
                          </span>
                          <span className="text-slate-200">{inc.urgency_reason}</span>
                        </div>
                      </div>

                      {/* Extracted Facts Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {/* Location */}
                        <div
                          className={`p-2.5 rounded-lg border ${
                            inc.location
                              ? 'bg-slate-950/80 border-slate-800'
                              : 'bg-red-950/35 border-red-500/50'
                          }`}
                        >
                          <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 flex items-center gap-1 mb-1">
                            <MapPin className={`w-3.5 h-3.5 ${inc.location ? 'text-cyan-400' : 'text-red-400'}`} />
                            Verified Location
                          </div>
                          {inc.location ? (
                            <div>
                              <div className="text-xs font-semibold text-slate-100">{inc.location}</div>
                              {inc.location_evidence && (
                                <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                                  Evidence: “{inc.location_evidence}”
                                </div>
                              )}
                            </div>
                          ) : (
                            <div>
                              <div className="inline-flex items-center gap-1 text-xs font-bold text-red-300">
                                <ShieldAlert className="w-3.5 h-3.5 text-red-400" />
                                MISSING LOCATION — DO NOT MERGE
                              </div>
                              <div className="text-[10px] text-red-200/80 mt-0.5">
                                Deduper skipped merge; callback required
                              </div>
                            </div>
                          )}
                        </div>

                        {/* People Affected */}
                        <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800">
                          <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 flex items-center gap-1 mb-1">
                            <Users className="w-3.5 h-3.5 text-indigo-400" />
                            People Affected
                          </div>
                          <div className="text-xs font-semibold text-slate-100">
                            {inc.people_count !== null ? `${inc.people_count} Person(s)` : 'Unspecified'}
                          </div>
                        </div>

                        {/* Injuries / Medical */}
                        <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800">
                          <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 flex items-center gap-1 mb-1">
                            <HeartPulse className="w-3.5 h-3.5 text-rose-400" />
                            Injuries / Hazard
                          </div>
                          <div className="text-xs font-semibold text-slate-100">{inc.injuries}</div>
                        </div>
                      </div>

                      {/* Advisory Response Plan (Ranked Suggestions Only — Never Auto-Dispatch) */}
                      <div className="bg-slate-950/90 border border-slate-800 rounded-lg p-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200 uppercase tracking-wider">
                            <Package className="w-4 h-4 text-emerald-400" />
                            <span>Ranked Response Suggestions ({AGENT_REGISTRY.planner.version})</span>
                          </div>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/40">
                            <Shield className="w-3 h-3" /> ADVISORY SUGGESTION ONLY — HUMAN AUTHORIZATION REQUIRED
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                          <div>
                            <div className="text-[10px] uppercase font-semibold text-slate-400 mb-1">
                              Suggested Teams (Priority Order)
                            </div>
                            <ul className="space-y-1 text-slate-200 font-medium">
                              {inc.recommended_teams.map((team, i) => (
                                <li key={i} className="bg-slate-900/90 px-2.5 py-1 rounded border border-slate-800">
                                  {team}
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div>
                            <div className="text-[10px] uppercase font-semibold text-slate-400 mb-1">
                              Suggested Equipment / Resources
                            </div>
                            {inc.recommended_resources.length > 0 ? (
                              <ul className="space-y-1 text-emerald-200 font-medium">
                                {inc.recommended_resources.map((res, i) => (
                                  <li key={i} className="bg-slate-900/90 px-2.5 py-1 rounded border border-slate-800">
                                    {res}
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <div className="text-slate-500 italic py-1">No physical resources suggested</div>
                            )}
                          </div>
                        </div>

                        {inc.advisory_note && (
                          <p className="text-[11px] text-slate-400 italic">
                            Planner Note: {inc.advisory_note}
                          </p>
                        )}
                      </div>

                      {/* Expandable 5-Stage Agent Trace Drawer */}
                      {traceOpen && (
                        <div className="bg-slate-950 border border-slate-800 rounded-lg p-3.5 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-mono font-bold uppercase text-cyan-300 flex items-center gap-1.5">
                              <Terminal className="w-3.5 h-3.5" /> 5-Stage Multi-Agent Execution Trace
                            </span>
                            <span className="text-[10px] font-mono text-slate-500">
                              Auditor: {inc.audit_summary}
                            </span>
                          </div>
                          <div className="space-y-1.5 pt-1">
                            {inc.agent_trace.map((step, i) => (
                              <div
                                key={i}
                                className="text-xs font-mono bg-slate-900/80 border border-slate-800/90 rounded px-2.5 py-1.5 flex flex-col sm:flex-row sm:items-center gap-1.5"
                              >
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span
                                    className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                                      step.status === 'OK' || step.status === 'PASS' || step.status === 'VERIFIED'
                                        ? 'bg-emerald-500/20 text-emerald-300'
                                        : step.status === 'MERGED'
                                        ? 'bg-purple-500/20 text-purple-300'
                                        : step.status === 'ADVISORY' || step.status === 'NEW'
                                        ? 'bg-cyan-500/20 text-cyan-300'
                                        : 'bg-amber-500/20 text-amber-300'
                                    }`}
                                  >
                                    {step.status}
                                  </span>
                                  <span className="text-cyan-300 font-semibold">{step.agent}</span>
                                </div>
                                <span className="text-slate-300 text-[11px]">{step.detail}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Card Footer: Trace Toggle + Human-in-the-Loop Controls */}
                      <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTraceIds((prev) => ({ ...prev, [inc.id]: !prev[inc.id] }))
                          }
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-mono text-slate-300 hover:text-white bg-slate-950 hover:bg-slate-800 border border-slate-800 transition"
                        >
                          <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                          <span>{traceOpen ? 'Hide Agent Trace' : 'Agent Trace & Prompt Versions'}</span>
                          {traceOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>

                        <div className="flex flex-wrap items-center gap-2 ml-auto">
                          {isRejected ? (
                            <button
                              type="button"
                              onClick={() => handleRestoreIncident(inc.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
                            >
                              <RotateCcw className="w-3.5 h-3.5" /> Restore to Queue
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(inc)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
                              >
                                <Edit3 className="w-3.5 h-3.5 text-cyan-400" />
                                Edit Fields
                              </button>

                              <button
                                type="button"
                                onClick={() => handleRejectIncident(inc.id)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-950/50 hover:bg-red-900/60 text-red-300 border border-red-500/40 transition"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Reject / Prank
                              </button>

                              {!isConfirmed && (
                                <button
                                  type="button"
                                  onClick={() => handleApproveIncident(inc.id)}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-md border border-emerald-400/40 transition"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Approve Advisory &amp; Queue
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* =====================================================================
          MODAL 1: INSPECT VERSIONED AGENT PROMPTS & SCHEMAS
         ===================================================================== */}
      {showRegistryModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-3xl w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-cyan-400" />
                <div>
                  <h3 className="font-bold text-sm uppercase tracking-wider text-white">
                    Modular Multi-Agent Prompt &amp; Schema Registry
                  </h3>
                  <p className="text-xs text-slate-400">
                    Version-pinned prompts governing Extractor → Prioritizer → Deduper → Planner → Auditor
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRegistryModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Agent Tabs */}
            <div className="px-5 pt-3 border-b border-slate-800 flex flex-wrap gap-1.5 bg-slate-950/60">
              {Object.entries(AGENT_REGISTRY).map(([key, ag]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedAgentTab(key)}
                  className={`px-3 py-2 rounded-t-lg text-xs font-semibold border-t border-x transition ${
                    selectedAgentTab === key
                      ? 'bg-slate-900 text-cyan-300 border-slate-700'
                      : 'bg-slate-950 text-slate-400 border-transparent hover:text-slate-200'
                  }`}
                >
                  {ag.stage}. {ag.name} ({ag.version})
                </button>
              ))}
            </div>

            {/* Selected Agent Prompt Content */}
            {(() => {
              const ag = AGENT_REGISTRY[selectedAgentTab];
              return (
                <div className="p-5 overflow-y-auto space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-lg p-3">
                    <div>
                      <div className="text-xs font-bold text-white">{ag.id}</div>
                      <div className="text-xs text-slate-400">{ag.role}</div>
                    </div>
                    <span className="px-2.5 py-1 rounded text-xs font-mono bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                      Model: {ag.model}
                    </span>
                  </div>

                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                      Versioned System Prompt
                    </div>
                    <pre className="bg-slate-950 border border-slate-800 rounded-lg p-3.5 text-xs font-mono text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {ag.systemPrompt}
                    </pre>
                  </div>

                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                      Output JSON Schema Contract
                    </div>
                    <pre className="bg-slate-950 border border-slate-800 rounded-lg p-3.5 text-xs font-mono text-emerald-300 overflow-x-auto leading-relaxed">
                      {ag.schemaContract}
                    </pre>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 2: OPERATOR EDIT & VERIFICATION MODAL
         ===================================================================== */}
      {editingIncident && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-cyan-400" />
                <h3 className="font-bold text-sm uppercase tracking-wider text-white">
                  Human Verification &amp; Field Override — {editingIncident.id}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingIncident(null)}
                className="text-slate-400 hover:text-white p-1 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 overflow-y-auto space-y-4">
              <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 text-xs font-mono text-slate-300">
                <span className="text-slate-500 block mb-1">ORIGINAL CITIZEN MESSAGE:</span>
                “{editingIncident.merged_reports[0]?.text}”
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Verified Location / Landmark
                  </label>
                  <input
                    type="text"
                    value={editingIncident.locationInput}
                    onChange={(e) =>
                      setEditingIncident({ ...editingIncident, locationInput: e.target.value })
                    }
                    placeholder="e.g., Ward 14, Howrah Maidan"
                    className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Urgency Tier
                  </label>
                  <select
                    value={editingIncident.urgencyInput}
                    onChange={(e) =>
                      setEditingIncident({ ...editingIncident, urgencyInput: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    People Affected
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={editingIncident.peopleInput}
                    onChange={(e) =>
                      setEditingIncident({ ...editingIncident, peopleInput: e.target.value })
                    }
                    placeholder="e.g., 4"
                    className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Injuries / Medical Hazard
                  </label>
                  <input
                    type="text"
                    value={editingIncident.injuriesInput}
                    onChange={(e) =>
                      setEditingIncident({ ...editingIncident, injuriesInput: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Advisory Teams (1 per line, priority ranked)
                </label>
                <textarea
                  rows={2}
                  value={editingIncident.teamsInput}
                  onChange={(e) =>
                    setEditingIncident({ ...editingIncident, teamsInput: e.target.value })
                  }
                  className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Advisory Resources (1 per line, priority ranked)
                </label>
                <textarea
                  rows={2}
                  value={editingIncident.resourcesInput}
                  onChange={(e) =>
                    setEditingIncident({ ...editingIncident, resourcesInput: e.target.value })
                  }
                  className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white font-mono"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingIncident(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save &amp; Approve Advisory
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
