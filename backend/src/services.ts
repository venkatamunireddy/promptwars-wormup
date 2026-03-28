// ============================================================
// NexusAI — Mock Microservices (Local Development)
// Simulates all 7 Cloud Functions with realistic responses
// ============================================================

import { v4 as uuid } from 'uuid';
import type {
  FlowType, ProcessedInput, ActionPlan, TriageDecision,
  RoutedAlert, FHIRRecord, AuditEntry, AuditStep, PIIReport,
  NexusResponse, KeyFinding, RecommendedAction, Priority
} from './types.js';

// ---- Timing Utility ----
const delay = (ms: number) => new Promise(r => setTimeout(r, ms));
const randomBetween = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min;

// ============================================================
// fn-dlp — PII Redactor Mock
// ============================================================
export async function fnDlp(text: string): Promise<{ redactedText: string; report: PIIReport }> {
  await delay(randomBetween(80, 200));

  const piiPatterns: { regex: RegExp; type: string }[] = [
    { regex: /\b\d{3}[-.]?\d{2}[-.]?\d{4}\b/g, type: 'US_SOCIAL_SECURITY_NUMBER' },
    { regex: /\b[\w.+-]+@[\w-]+\.[\w.]+\b/g, type: 'EMAIL_ADDRESS' },
    { regex: /\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/g, type: 'PHONE_NUMBER' },
    { regex: /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, type: 'CREDIT_CARD_NUMBER' },
  ];

  let redacted = text;
  const foundTypes: string[] = [];
  const redactedFields: string[] = [];

  for (const pattern of piiPatterns) {
    const matches = text.match(pattern.regex);
    if (matches) {
      foundTypes.push(pattern.type);
      matches.forEach(m => {
        redacted = redacted.replace(m, `[${pattern.type}]`);
        redactedFields.push(pattern.type);
      });
    }
  }

  return {
    redactedText: redacted,
    report: {
      itemsFound: redactedFields.length,
      infoTypes: [...new Set(foundTypes)],
      redactedFields,
    },
  };
}

// ============================================================
// fn-ingest — Input Normalizer Mock
// ============================================================
export async function fnIngest(
  flowType: FlowType,
  textContent?: string,
  hasImage?: boolean,
  hasAudio?: boolean
): Promise<ProcessedInput> {
  const steps: { name: string; status: 'completed'; durationMs: number; output: string }[] = [];
  const startTime = Date.now();

  // Speech-to-Text mock
  if (hasAudio) {
    await delay(randomBetween(200, 500));
    steps.push({
      name: 'Speech-to-Text Transcription',
      status: 'completed',
      durationMs: randomBetween(800, 1500),
      output: 'Audio transcribed successfully via Google Speech-to-Text API',
    });
  }

  // Cloud Vision OCR mock
  if (hasImage) {
    await delay(randomBetween(200, 400));
    steps.push({
      name: 'Cloud Vision OCR',
      status: 'completed',
      durationMs: randomBetween(600, 1200),
      output: 'Document text extracted via Cloud Vision API',
    });
  }

  // Input sanitization
  await delay(randomBetween(50, 100));
  steps.push({
    name: 'Input Sanitization',
    status: 'completed',
    durationMs: randomBetween(20, 80),
    output: 'XSS prevention + payload validation passed',
  });

  const { redactedText, report } = await fnDlp(textContent || '');
  steps.push({
    name: 'PII Redaction (Cloud DLP)',
    status: 'completed',
    durationMs: randomBetween(100, 300),
    output: `Scanned for PII: ${report.itemsFound} items redacted`,
  });

  const mockTranscriptions: Record<FlowType, string> = {
    medical: 'Patient reports severe chest pain radiating to left arm, started 30 minutes ago. History of hypertension. Currently taking lisinopril 10mg daily. Prescription shows: Metoprolol 50mg BID, Aspirin 81mg daily, Atorvastatin 40mg nightly.',
    disaster: 'Category 4 hurricane approaching coastal region. Wind speeds 130 mph. Storm surge warning 8-12 feet. Mandatory evacuation Zone A. 3 shelters at capacity. Need additional resources at coordinates 29.7604, -95.3698.',
    civic: 'Multiple complaints regarding broken water main at 1234 Main Street causing flooding for past 72 hours. Storm drain blocked. Area residents report contaminated water supply. Building inspector found structural damage to adjacent property.',
  };

  const mockOCR: Record<FlowType, string> = {
    medical: 'Rx: Metoprolol Tartrate 50mg — Take one tablet by mouth twice daily. Aspirin 81mg — Take one tablet daily. Atorvastatin 40mg — Take one tablet at bedtime. Dr. Sarah Chen, MD | License #A-48291',
    disaster: 'EMERGENCY BULLETIN: Tropical Storm upgraded to Hurricane. National Weather Service advisory #47. Estimated landfall: T+18 hours.',
    civic: 'DEPT OF PUBLIC WORKS — INCIDENT REPORT #2024-0847. Location: 1234 Main St. Category: Infrastructure — Water Main. Status: UNRESOLVED. Days Open: 3.',
  };

  return {
    id: uuid(),
    flowType,
    extractedText: redactedText || mockTranscriptions[flowType],
    ocrText: hasImage ? mockOCR[flowType] : undefined,
    transcribedAudio: hasAudio ? mockTranscriptions[flowType] : undefined,
    rawTextInput: textContent || undefined,
    piiRedacted: report.itemsFound > 0,
    piiReport: report,
    processingSteps: steps,
  };
}

// ============================================================
// fn-gemini — Multimodal AI Engine Mock
// ============================================================
export async function fnGemini(input: ProcessedInput): Promise<ActionPlan> {
  await delay(randomBetween(400, 900));

  const plans: Record<FlowType, ActionPlan> = {
    medical: {
      summary: 'Acute cardiac event suspected — Patient presenting with classic angina symptoms (chest pain radiating to left arm) with hypertension history. Prescription analysis reveals cardiovascular medication regimen indicating pre-existing cardiac condition. IMMEDIATE ER triage recommended.',
      urgencyLevel: 'P0',
      keyFindings: [
        { category: 'Symptom Analysis', description: 'Chest pain with left arm radiation — classic angina pattern', confidence: 0.94, source: 'Audio Transcription + Gemini Analysis' },
        { category: 'Medical History', description: 'Hypertension with active cardiovascular medication regimen', confidence: 0.91, source: 'Prescription OCR + Gemini Cross-Reference' },
        { category: 'Medication Interaction', description: 'Current Metoprolol + Lisinopril regimen suggests managed cardiac condition', confidence: 0.88, source: 'FHIR MedicationRequest Analysis' },
        { category: 'Risk Assessment', description: 'High risk for acute myocardial infarction based on symptom + history correlation', confidence: 0.92, source: 'Vertex AI Risk Classifier' },
      ],
      recommendedActions: [
        { action: 'Dispatch EMS to patient location immediately', priority: 'P0', assignedTo: 'Emergency Medical Services', deadline: 'IMMEDIATE', rationale: 'Classic MI presentation with cardiac history' },
        { action: 'Alert nearest ER — prepare cardiac catheterization lab', priority: 'P0', assignedTo: 'City General Hospital — Emergency Dept', deadline: '< 5 minutes', rationale: 'Anticipated need for PCI intervention' },
        { action: 'Prepare 12-lead ECG upon patient arrival', priority: 'P0', assignedTo: 'ER Triage Nurse', deadline: 'Upon arrival', rationale: 'Standard STEMI protocol' },
        { action: 'Review medication reconciliation — hold Metoprolol pending evaluation', priority: 'P1', assignedTo: 'ER Physician', deadline: '< 15 minutes', rationale: 'Beta-blocker management during acute event' },
      ],
      structuredData: {
        patientSymptoms: ['chest_pain', 'left_arm_radiation'],
        vitalSigns: { heartRate: 'elevated_suspected', bloodPressure: 'hypertensive' },
        medications: ['metoprolol_50mg_bid', 'aspirin_81mg_daily', 'atorvastatin_40mg_nightly', 'lisinopril_10mg_daily'],
        provisionalDiagnosis: 'Suspected Acute Coronary Syndrome (ACS)',
        stemiProtocol: true,
      },
      confidence: 0.93,
      processingTimeMs: randomBetween(1200, 2800),
    },

    disaster: {
      summary: 'Category 4 hurricane imminent — Multi-source intelligence synthesis confirms catastrophic threat level. Storm surge + wind damage will overwhelm current shelter capacity. IMMEDIATE resource redeployment required for Zone A evacuation and shelter overflow management.',
      urgencyLevel: 'P0',
      keyFindings: [
        { category: 'Threat Assessment', description: 'Category 4 hurricane with 130mph winds — catastrophic damage expected', confidence: 0.97, source: 'NWS Feed + Weather JSON Integration' },
        { category: 'Infrastructure', description: '3 of 5 emergency shelters at capacity — overflow imminent', confidence: 0.89, source: 'Social Media + Field Reports' },
        { category: 'Storm Surge', description: '8-12 foot surge — coastal flooding Zone A through Zone C', confidence: 0.94, source: 'NWS Advisory #47 + NOAA Data' },
        { category: 'Timeline', description: 'Estimated landfall T+18 hours — evacuation window closing', confidence: 0.91, source: 'Trajectory Model Consensus' },
      ],
      recommendedActions: [
        { action: 'Open auxiliary shelters at Schools 7, 12, and Community Center B', priority: 'P0', assignedTo: 'Emergency Management Agency', deadline: '< 2 hours', rationale: 'Current shelters at capacity — 2,400 additional beds needed' },
        { action: 'Deploy National Guard convoy for Zone A forced evacuation', priority: 'P0', assignedTo: 'State Emergency Operations', deadline: '< 4 hours', rationale: 'Mandatory evacuation compliance at 62%' },
        { action: 'Pre-position water rescue assets at coordinates 29.76, -95.37', priority: 'P0', assignedTo: 'Coast Guard + Local Fire Dept', deadline: '< 6 hours', rationale: 'Surge zone rescue staging' },
        { action: 'Activate mutual aid agreements with 3 adjacent counties', priority: 'P1', assignedTo: 'County Emergency Director', deadline: '< 8 hours', rationale: 'Resource augmentation for sustained ops' },
      ],
      structuredData: {
        hurricaneCategory: 4,
        windSpeedMph: 130,
        stormSurgeFeet: { min: 8, max: 12 },
        evacuationZones: ['A', 'B'],
        shelterCapacity: { current: 3, total: 5, overflow: true },
        landfallEta: 'T+18 hours',
        affectedPopulation: 45000,
      },
      confidence: 0.95,
      processingTimeMs: randomBetween(1500, 3200),
    },

    civic: {
      summary: 'Critical infrastructure failure — Water main break at 1234 Main St causing active flooding for 72+ hours. Cross-referenced with 14 resident complaints, building inspection report, and public works incident log. Water contamination risk elevated. Immediate DPW dispatch + health advisory required.',
      urgencyLevel: 'P1',
      keyFindings: [
        { category: 'Infrastructure Damage', description: 'Active water main break — 72 hours unresolved, structural damage reported', confidence: 0.96, source: 'Document OCR + Complaint Cross-Reference' },
        { category: 'Public Health Risk', description: 'Water contamination reports from adjacent properties', confidence: 0.82, source: 'Resident Complaints + Voice Analysis' },
        { category: 'SLA Violation', description: 'Incident #2024-0847 exceeds 48-hour response SLA by 24+ hours', confidence: 0.99, source: 'DPW Incident Report OCR' },
        { category: 'Escalation Required', description: '14 complaints aggregated — qualifies for emergency dispatch', confidence: 0.90, source: 'Complaint Database Cross-Reference' },
      ],
      recommendedActions: [
        { action: 'Emergency DPW crew dispatch — isolate water main break', priority: 'P0', assignedTo: 'Dept of Public Works — Emergency Crew', deadline: '< 4 hours', rationale: '72-hour active break with contamination risk' },
        { action: 'Issue boil-water advisory for 1200-1300 block Main St', priority: 'P1', assignedTo: 'Public Health Department', deadline: '< 2 hours', rationale: 'Contamination reports from multiple residents' },
        { action: 'Building structural assessment — adjacent properties', priority: 'P1', assignedTo: 'Building Inspector — Code Enforcement', deadline: '< 24 hours', rationale: 'Flood damage to foundation reported' },
        { action: 'SLA violation report to City Manager office', priority: 'P2', assignedTo: 'Constituent Services', deadline: '< 48 hours', rationale: 'Transparency + accountability tracking' },
      ],
      structuredData: {
        incidentNumber: '2024-0847',
        location: '1234 Main Street',
        category: 'Infrastructure — Water Main',
        daysOpen: 3,
        complaintsReceived: 14,
        slaStatus: 'VIOLATED',
        affectedResidents: 48,
        contaminationRisk: 'elevated',
      },
      confidence: 0.91,
      processingTimeMs: randomBetween(1000, 2500),
    },
  };

  return plans[input.flowType];
}

// ============================================================
// fn-triage — Priority Classifier Mock
// ============================================================
export async function fnTriage(plan: ActionPlan, flowType: FlowType): Promise<TriageDecision> {
  await delay(randomBetween(100, 300));

  const decisions: Record<FlowType, TriageDecision> = {
    medical: {
      priority: 'P0',
      confidenceScore: 0.94,
      classification: 'CARDIAC_EMERGENCY',
      subClassification: 'Suspected Acute Coronary Syndrome',
      riskFactors: ['Chest pain with radiation', 'Hypertension history', 'Age-related cardiac risk', 'Active cardiovascular medications'],
      requiredResources: ['EMS Ambulance (ALS)', 'Cardiac Catheterization Lab', 'Cardiologist on-call', '12-lead ECG'],
      estimatedResponseTime: '< 8 minutes',
      escalationPath: ['ER Triage → Attending Physician → Interventional Cardiologist → Cardiac Surgery (if needed)'],
    },
    disaster: {
      priority: 'P0',
      confidenceScore: 0.97,
      classification: 'NATURAL_DISASTER',
      subClassification: 'Category 4 Hurricane — Imminent Landfall',
      riskFactors: ['130mph sustained winds', '8-12ft storm surge', 'Shelter capacity exceeded', '38% non-compliance with evacuation'],
      requiredResources: ['National Guard — 2 battalions', 'Water rescue teams x 6', 'Auxiliary shelters x 3', 'Emergency supply convoy'],
      estimatedResponseTime: '< 2 hours (field staging)',
      escalationPath: ['County EOC → State Emergency Ops → FEMA Region VI → Federal Declaration'],
    },
    civic: {
      priority: 'P1',
      confidenceScore: 0.91,
      classification: 'INFRASTRUCTURE_FAILURE',
      subClassification: 'Water Main Break — Contamination Risk',
      riskFactors: ['72-hour unresolved breach', 'Water contamination reports', 'Structural damage to adjacent building', 'SLA violation'],
      requiredResources: ['DPW Emergency Crew', 'Water quality testing kit', 'Building inspector', 'Temporary water supply tanker'],
      estimatedResponseTime: '< 4 hours',
      escalationPath: ['DPW Supervisor → City Engineer → Public Health Director → City Manager'],
    },
  };

  return decisions[flowType];
}

// ============================================================
// fn-route — Alert Router Mock
// ============================================================
export async function fnRoute(flowType: FlowType, _triage: TriageDecision): Promise<RoutedAlert> {
  await delay(randomBetween(150, 400));

  const destinations: Record<FlowType, RoutedAlert> = {
    medical: {
      alertId: uuid(),
      destination: {
        name: 'City General Hospital — Emergency Department',
        type: 'hospital',
        address: '500 University Drive, Medical District',
        phone: '+1 (555) 234-5678',
        coordinates: { lat: 40.7589, lng: -73.9851 },
        distance: '2.4 km',
        eta: '7 minutes',
      },
      route: { distanceKm: 2.4, durationMinutes: 7 },
      dispatchStatus: 'dispatched',
      dispatchedAt: new Date().toISOString(),
    },
    disaster: {
      alertId: uuid(),
      destination: {
        name: 'County Emergency Operations Center',
        type: 'field_team',
        address: '1400 Emergency Management Blvd',
        phone: '+1 (555) 911-0001',
        coordinates: { lat: 29.7604, lng: -95.3698 },
        distance: '12.8 km',
        eta: '18 minutes',
      },
      route: { distanceKm: 12.8, durationMinutes: 18 },
      dispatchStatus: 'dispatched',
      dispatchedAt: new Date().toISOString(),
    },
    civic: {
      alertId: uuid(),
      destination: {
        name: 'Dept of Public Works — Emergency Dispatch',
        type: 'government_office',
        address: '900 Municipal Center Drive',
        phone: '+1 (555) 311-0047',
        coordinates: { lat: 40.7128, lng: -74.0060 },
        distance: '5.1 km',
        eta: '14 minutes',
      },
      route: { distanceKm: 5.1, durationMinutes: 14 },
      dispatchStatus: 'dispatched',
      dispatchedAt: new Date().toISOString(),
    },
  };

  return destinations[flowType];
}

// ============================================================
// fn-healthcare — FHIR Pipeline Mock
// ============================================================
export async function fnHealthcare(plan: ActionPlan): Promise<FHIRRecord> {
  await delay(randomBetween(150, 350));

  return {
    resourceType: 'Bundle',
    id: uuid(),
    patient: {
      resourceType: 'Patient',
      id: uuid(),
      name: [{ family: 'Doe', given: ['John'] }],
      gender: 'male',
      birthDate: '1965-03-15',
    },
    observations: [
      {
        resourceType: 'Observation',
        id: uuid(),
        status: 'preliminary',
        code: { coding: [{ system: 'http://loinc.org', code: '29463-7', display: 'Chest Pain Assessment' }] },
        valueString: 'Severe chest pain radiating to left arm, onset 30 minutes ago',
      },
      {
        resourceType: 'Observation',
        id: uuid(),
        status: 'preliminary',
        code: { coding: [{ system: 'http://loinc.org', code: '55284-4', display: 'Blood Pressure' }] },
        valueString: 'Hypertensive — exact reading pending',
      },
    ],
    medications: [
      {
        resourceType: 'MedicationRequest',
        id: uuid(),
        status: 'active',
        medicationCodeableConcept: { text: 'Metoprolol Tartrate 50mg' },
        dosageInstruction: [{ text: 'Take one tablet by mouth twice daily' }],
      },
      {
        resourceType: 'MedicationRequest',
        id: uuid(),
        status: 'active',
        medicationCodeableConcept: { text: 'Aspirin 81mg' },
        dosageInstruction: [{ text: 'Take one tablet daily' }],
      },
      {
        resourceType: 'MedicationRequest',
        id: uuid(),
        status: 'active',
        medicationCodeableConcept: { text: 'Atorvastatin 40mg' },
        dosageInstruction: [{ text: 'Take one tablet at bedtime' }],
      },
      {
        resourceType: 'MedicationRequest',
        id: uuid(),
        status: 'active',
        medicationCodeableConcept: { text: 'Lisinopril 10mg' },
        dosageInstruction: [{ text: 'Take one tablet daily' }],
      },
    ],
    validated: true,
  };
}

// ============================================================
// fn-audit — BigQuery Logger Mock
// ============================================================
export async function fnAudit(
  requestId: string,
  flowType: FlowType,
  input: ProcessedInput,
  plan: ActionPlan,
  triage: TriageDecision,
  route: RoutedAlert,
  totalTimeMs: number,
): Promise<AuditEntry> {
  await delay(randomBetween(50, 150));

  const now = new Date();
  const steps: AuditStep[] = [
    { stepName: 'Input Received', service: 'fn-ingest', status: 'success', durationMs: randomBetween(50, 200), details: `Flow: ${flowType} | Media: ${input.ocrText ? 'image' : ''}${input.transcribedAudio ? '+audio' : ''}${input.rawTextInput ? '+text' : ''}`, timestamp: new Date(now.getTime() - totalTimeMs).toISOString() },
    { stepName: 'PII Redaction', service: 'fn-dlp', status: input.piiRedacted ? 'warning' : 'success', durationMs: randomBetween(100, 300), details: `${input.piiReport?.itemsFound || 0} PII items redacted via Cloud DLP`, timestamp: new Date(now.getTime() - totalTimeMs + 300).toISOString() },
    { stepName: 'Speech-to-Text', service: 'fn-ingest', status: 'success', durationMs: randomBetween(800, 1500), details: 'Audio transcribed via Google Speech-to-Text API', timestamp: new Date(now.getTime() - totalTimeMs + 600).toISOString() },
    { stepName: 'Cloud Vision OCR', service: 'fn-ingest', status: 'success', durationMs: randomBetween(600, 1200), details: 'Document text extracted via Cloud Vision API', timestamp: new Date(now.getTime() - totalTimeMs + 1000).toISOString() },
    { stepName: 'Gemini Multimodal Analysis', service: 'fn-gemini', status: 'success', durationMs: plan.processingTimeMs, details: `Structured output generated | Confidence: ${(plan.confidence * 100).toFixed(0)}%`, timestamp: new Date(now.getTime() - totalTimeMs + 1500).toISOString() },
    { stepName: 'Vertex AI Classification', service: 'fn-triage', status: 'success', durationMs: randomBetween(200, 500), details: `Priority: ${triage.priority} | Class: ${triage.classification}`, timestamp: new Date(now.getTime() - totalTimeMs + 2500).toISOString() },
    { stepName: 'Alert Routing', service: 'fn-route', status: 'success', durationMs: randomBetween(150, 400), details: `Routed to: ${route.destination.name} | ETA: ${route.destination.eta}`, timestamp: new Date(now.getTime() - totalTimeMs + 3000).toISOString() },
    { stepName: 'BigQuery Audit Log', service: 'fn-audit', status: 'success', durationMs: randomBetween(80, 200), details: 'Streaming insert to nexusai_audit.events', timestamp: new Date(now.getTime() - 200).toISOString() },
  ];

  return {
    auditId: uuid(),
    requestId,
    flowType,
    userId: 'demo-user',
    inputHash: `sha256:${uuid().replace(/-/g, '').substring(0, 16)}`,
    steps,
    finalOutcome: `${triage.priority} — ${triage.classification} — Dispatched to ${route.destination.name}`,
    totalProcessingTimeMs: totalTimeMs,
    timestamp: now.toISOString(),
  };
}

// ============================================================
// ORCHESTRATOR — Full Pipeline
// ============================================================
export async function processRequest(
  flowType: FlowType,
  textContent?: string,
  hasImage?: boolean,
  hasAudio?: boolean,
): Promise<NexusResponse> {
  const requestId = uuid();
  const pipelineStart = Date.now();

  // Step 1: Ingest + PII Redaction
  const processedInput = await fnIngest(flowType, textContent, hasImage, hasAudio);

  // Step 2: Gemini Multimodal Analysis
  const actionPlan = await fnGemini(processedInput);

  // Step 3: Triage Classification
  const triageDecision = await fnTriage(actionPlan, flowType);

  // Step 4: Alert Routing
  const routedAlert = await fnRoute(flowType, triageDecision);

  // Step 5: FHIR Pipeline (medical only)
  let fhirRecord: FHIRRecord | undefined;
  if (flowType === 'medical') {
    fhirRecord = await fnHealthcare(actionPlan);
  }

  const totalTimeMs = Date.now() - pipelineStart;

  // Step 6: Audit Logging
  const auditTrail = await fnAudit(requestId, flowType, processedInput, actionPlan, triageDecision, routedAlert, totalTimeMs);

  return {
    requestId,
    flowType,
    actionPlan,
    triageDecision,
    routedAlert,
    fhirRecord,
    auditTrail,
    totalProcessingTimeMs: totalTimeMs,
    timestamp: new Date().toISOString(),
  };
}
