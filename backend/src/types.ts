// ============================================================
// NexusAI — Shared Type Definitions
// ============================================================

// ---- Input Types ----
export type MediaType = 'text' | 'image' | 'audio' | 'document' | 'json_feed';
export type FlowType = 'medical' | 'disaster' | 'civic';
export type Priority = 'P0' | 'P1' | 'P2' | 'P3' | 'P4';

export interface RawInput {
  id: string;
  flowType: FlowType;
  textContent?: string;
  mediaFiles?: MediaFile[];
  timestamp: string;
  userId: string;
}

export interface MediaFile {
  name: string;
  type: MediaType;
  mimeType: string;
  size: number;
  base64?: string;
  url?: string;
}

export interface ProcessedInput {
  id: string;
  flowType: FlowType;
  extractedText: string;
  ocrText?: string;
  transcribedAudio?: string;
  rawTextInput?: string;
  mediaAnalysis?: string;
  piiRedacted: boolean;
  piiReport?: PIIReport;
  processingSteps: ProcessingStep[];
}

// ---- PII / DLP Types ----
export interface PIIReport {
  itemsFound: number;
  infoTypes: string[];
  redactedFields: string[];
}

// ---- Gemini Output Types ----
export interface ActionPlan {
  summary: string;
  urgencyLevel: Priority;
  keyFindings: KeyFinding[];
  recommendedActions: RecommendedAction[];
  structuredData: Record<string, unknown>;
  confidence: number;
  processingTimeMs: number;
}

export interface KeyFinding {
  category: string;
  description: string;
  confidence: number;
  source: string;
}

export interface RecommendedAction {
  action: string;
  priority: Priority;
  assignedTo: string;
  deadline: string;
  rationale: string;
}

// ---- Triage Types ----
export interface TriageDecision {
  priority: Priority;
  confidenceScore: number;
  classification: string;
  subClassification: string;
  riskFactors: string[];
  requiredResources: string[];
  estimatedResponseTime: string;
  escalationPath: string[];
}

// ---- Routing Types ----
export interface RoutedAlert {
  alertId: string;
  destination: AlertDestination;
  route?: RouteInfo;
  dispatchStatus: 'pending' | 'dispatched' | 'acknowledged' | 'resolved';
  dispatchedAt: string;
}

export interface AlertDestination {
  name: string;
  type: 'hospital' | 'fire_station' | 'police' | 'government_office' | 'field_team' | 'custom';
  address: string;
  phone: string;
  coordinates: { lat: number; lng: number };
  distance: string;
  eta: string;
}

export interface RouteInfo {
  distanceKm: number;
  durationMinutes: number;
  polyline?: string;
}

// ---- FHIR Types ----
export interface FHIRRecord {
  resourceType: string;
  id: string;
  patient?: FHIRPatient;
  observations?: FHIRObservation[];
  medications?: FHIRMedication[];
  validated: boolean;
  validationErrors?: string[];
}

export interface FHIRPatient {
  resourceType: 'Patient';
  id: string;
  name: { family: string; given: string[] }[];
  gender: string;
  birthDate?: string;
}

export interface FHIRObservation {
  resourceType: 'Observation';
  id: string;
  status: string;
  code: { coding: { system: string; code: string; display: string }[] };
  valueQuantity?: { value: number; unit: string };
  valueString?: string;
}

export interface FHIRMedication {
  resourceType: 'MedicationRequest';
  id: string;
  status: string;
  medicationCodeableConcept: { text: string };
  dosageInstruction?: { text: string }[];
}

// ---- Audit Types ----
export interface AuditEntry {
  auditId: string;
  requestId: string;
  flowType: FlowType;
  userId: string;
  inputHash: string;
  steps: AuditStep[];
  finalOutcome: string;
  totalProcessingTimeMs: number;
  timestamp: string;
}

export interface AuditStep {
  stepName: string;
  service: string;
  status: 'success' | 'warning' | 'error';
  durationMs: number;
  details: string;
  timestamp: string;
}

// ---- Processing Step ----
export interface ProcessingStep {
  name: string;
  status: 'pending' | 'running' | 'completed' | 'error';
  durationMs?: number;
  output?: string;
}

// ---- Full Response ----
export interface NexusResponse {
  requestId: string;
  flowType: FlowType;
  actionPlan: ActionPlan;
  triageDecision: TriageDecision;
  routedAlert: RoutedAlert;
  fhirRecord?: FHIRRecord;
  auditTrail: AuditEntry;
  totalProcessingTimeMs: number;
  timestamp: string;
}
