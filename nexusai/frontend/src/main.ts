// ============================================================
// NexusAI — Main Application
// ============================================================

const API_BASE = 'http://localhost:3001';

// ---- Types (mirrored from backend) ----
type FlowType = 'medical' | 'disaster' | 'civic';
type Priority = 'P0' | 'P1' | 'P2' | 'P3' | 'P4';

interface NexusResponse {
  requestId: string;
  flowType: FlowType;
  actionPlan: {
    summary: string;
    urgencyLevel: Priority;
    keyFindings: { category: string; description: string; confidence: number; source: string }[];
    recommendedActions: { action: string; priority: Priority; assignedTo: string; deadline: string; rationale: string }[];
    structuredData: Record<string, unknown>;
    confidence: number;
    processingTimeMs: number;
  };
  triageDecision: {
    priority: Priority;
    confidenceScore: number;
    classification: string;
    subClassification: string;
    riskFactors: string[];
    requiredResources: string[];
    estimatedResponseTime: string;
    escalationPath: string[];
  };
  routedAlert: {
    alertId: string;
    destination: {
      name: string;
      type: string;
      address: string;
      phone: string;
      coordinates: { lat: number; lng: number };
      distance: string;
      eta: string;
    };
    route?: { distanceKm: number; durationMinutes: number };
    dispatchStatus: string;
    dispatchedAt: string;
  };
  fhirRecord?: {
    resourceType: string;
    id: string;
    patient?: { resourceType: string; id: string; name: { family: string; given: string[] }[]; gender: string; birthDate?: string };
    observations?: { resourceType: string; id: string; status: string; code: { coding: { system: string; code: string; display: string }[] }; valueString?: string }[];
    medications?: { resourceType: string; id: string; status: string; medicationCodeableConcept: { text: string }; dosageInstruction?: { text: string }[] }[];
    validated: boolean;
  };
  auditTrail: {
    auditId: string;
    requestId: string;
    flowType: FlowType;
    steps: { stepName: string; service: string; status: string; durationMs: number; details: string; timestamp: string }[];
    finalOutcome: string;
    totalProcessingTimeMs: number;
    timestamp: string;
  };
  totalProcessingTimeMs: number;
  timestamp: string;
}

interface AnalyticsData {
  totalRequests: number;
  byFlow: { medical: number; disaster: number; civic: number };
  avgResponseTimeMs: number;
  p95ResponseTimeMs: number;
  triageDistribution: Record<string, number>;
  last24Hours: { hour: number; count: number; avgTimeMs: number }[];
  recentActivity: { id: string; flow: string; priority: string; summary: string; time: string }[];
}

// ---- State ----
let selectedFlow: FlowType = 'medical';
let isRecording = false;
let mediaRecorder: MediaRecorder | null = null;
let audioChunks: Blob[] = [];
let recordingStartTime = 0;
let timerInterval: number | null = null;
let uploadedFiles: File[] = [];
let audioBlob: Blob | null = null;

// ---- DOM Helpers ----
const $ = (sel: string) => document.querySelector(sel);
const $$ = (sel: string) => document.querySelectorAll(sel);

// ---- Initialize ----
document.addEventListener('DOMContentLoaded', () => {
  initFlowSelector();
  initUploadZone();
  initVoiceRecorder();
  initProcessButton();
  initTextInput();
  loadAnalytics();
});

// ============================================================
// Flow Selector
// ============================================================
function initFlowSelector() {
  const cards = $$('.flow-card');
  cards.forEach(card => {
    card.addEventListener('click', () => {
      cards.forEach(c => c.classList.remove('active'));
      card.classList.add('active');
      selectedFlow = (card as HTMLElement).dataset.flow as FlowType;
      updatePlaceholder();
    });
  });
}

function updatePlaceholder() {
  const textarea = $('#text-input') as HTMLTextAreaElement;
  const placeholders: Record<FlowType, string> = {
    medical: 'Describe symptoms, paste medical records, or type patient information...\n\nExample: "Patient reports severe chest pain radiating to left arm. History of hypertension. Currently on Metoprolol 50mg."',
    disaster: 'Paste news feeds, weather alerts, social media reports, or JSON data...\n\nExample: "Category 4 hurricane approaching. Wind speeds 130 mph. Storm surge 8-12 feet. 3 shelters at capacity."',
    civic: 'Paste government documents, describe complaints, or type grievance details...\n\nExample: "Broken water main at 1234 Main St causing flooding for 72 hours. Multiple resident complaints filed."',
  };
  textarea.placeholder = placeholders[selectedFlow];
}

// ============================================================
// Text Input
// ============================================================
function initTextInput() {
  const textarea = $('#text-input') as HTMLTextAreaElement;
  const counter = $('#char-count') as HTMLElement;
  textarea.addEventListener('input', () => {
    counter.textContent = String(textarea.value.length);
  });
  updatePlaceholder();
}

// ============================================================
// File Upload / Drop Zone
// ============================================================
function initUploadZone() {
  const dropZone = $('#drop-zone') as HTMLElement;
  const fileInput = $('#file-input') as HTMLInputElement;

  ['dragenter', 'dragover'].forEach(evt => {
    dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropZone.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach(evt => {
    dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropZone.classList.remove('drag-over');
    });
  });

  dropZone.addEventListener('drop', (e: DragEvent) => {
    const files = e.dataTransfer?.files;
    if (files) handleFiles(Array.from(files));
  });

  fileInput.addEventListener('change', () => {
    if (fileInput.files) handleFiles(Array.from(fileInput.files));
    fileInput.value = '';
  });
}

function handleFiles(files: File[]) {
  uploadedFiles.push(...files);
  renderFilePreviews();
}

function removeFile(index: number) {
  uploadedFiles.splice(index, 1);
  renderFilePreviews();
}

function renderFilePreviews() {
  const container = $('#file-preview') as HTMLElement;
  container.innerHTML = uploadedFiles.map((f, i) => `
    <div class="file-thumb">
      <span>${getFileIcon(f.type)} ${f.name}</span>
      <button class="file-thumb-remove" onclick="window.__removeFile(${i})">×</button>
    </div>
  `).join('');
}

function getFileIcon(type: string): string {
  if (type.startsWith('image/')) return '🖼️';
  if (type.includes('pdf')) return '📄';
  return '📎';
}

// Expose to global for inline handlers
(window as any).__removeFile = removeFile;

// ============================================================
// Voice Recorder
// ============================================================
function initVoiceRecorder() {
  const btn = $('#record-btn') as HTMLElement;
  btn.addEventListener('click', toggleRecording);
}

async function toggleRecording() {
  if (isRecording) {
    stopRecording();
  } else {
    await startRecording();
  }
}

async function startRecording() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaRecorder = new MediaRecorder(stream);
    audioChunks = [];

    mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) audioChunks.push(e.data);
    };

    mediaRecorder.onstop = () => {
      audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
      stream.getTracks().forEach(t => t.stop());
      const status = $('#voice-status') as HTMLElement;
      status.textContent = `✅ Recording saved (${(audioBlob.size / 1024).toFixed(1)} KB)`;
      status.style.color = 'var(--accent-emerald)';
    };

    mediaRecorder.start();
    isRecording = true;
    recordingStartTime = Date.now();

    const btn = $('#record-btn') as HTMLElement;
    btn.classList.add('recording');

    const status = $('#voice-status') as HTMLElement;
    status.textContent = 'Recording... Click to stop';
    status.style.color = 'var(--accent-rose)';

    const timer = $('#voice-timer') as HTMLElement;
    timer.style.display = 'block';

    const visualizer = $('#voice-visualizer') as HTMLCanvasElement;
    visualizer.style.display = 'block';
    startVisualization(stream, visualizer);

    timerInterval = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - recordingStartTime) / 1000);
      const min = Math.floor(elapsed / 60).toString().padStart(2, '0');
      const sec = (elapsed % 60).toString().padStart(2, '0');
      timer.textContent = `${min}:${sec}`;
    }, 1000);
  } catch {
    const status = $('#voice-status') as HTMLElement;
    status.textContent = '⚠️ Microphone access denied';
    status.style.color = 'var(--priority-p2)';
  }
}

function stopRecording() {
  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    mediaRecorder.stop();
  }
  isRecording = false;
  const btn = $('#record-btn') as HTMLElement;
  btn.classList.remove('recording');
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function startVisualization(stream: MediaStream, canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const audioCtx = new AudioContext();
  const source = audioCtx.createMediaStreamSource(stream);
  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 256;
  source.connect(analyser);

  const bufferLength = analyser.frequencyBinCount;
  const dataArray = new Uint8Array(bufferLength);

  canvas.width = 300;
  canvas.height = 50;

  function draw() {
    if (!isRecording) {
      audioCtx.close();
      return;
    }
    requestAnimationFrame(draw);

    analyser.getByteFrequencyData(dataArray);
    ctx!.clearRect(0, 0, canvas.width, canvas.height);

    const barWidth = (canvas.width / bufferLength) * 2;
    let x = 0;

    for (let i = 0; i < bufferLength; i++) {
      const barHeight = (dataArray[i] / 255) * canvas.height;
      const r = 99 + (dataArray[i] / 255) * 140;
      const g = 102 - (dataArray[i] / 255) * 40;
      const b = 241;
      ctx!.fillStyle = `rgba(${r}, ${g}, ${b}, 0.8)`;
      ctx!.fillRect(x, canvas.height - barHeight, barWidth - 1, barHeight);
      x += barWidth;
    }
  }
  draw();
}

// ============================================================
// Process Button — Main Pipeline
// ============================================================
function initProcessButton() {
  const btn = $('#process-btn') as HTMLButtonElement;
  btn.addEventListener('click', handleProcess);
}

async function handleProcess() {
  const btn = $('#process-btn') as HTMLButtonElement;
  const textContent = ($('#text-input') as HTMLTextAreaElement).value;

  if (!textContent && uploadedFiles.length === 0 && !audioBlob) {
    shakeElement(btn);
    return;
  }

  btn.disabled = true;
  btn.querySelector('.process-btn-text')!.textContent = '⏳ Processing...';

  // Show processing section
  const processSection = $('#processing-section') as HTMLElement;
  const resultsSection = $('#results-section') as HTMLElement;
  processSection.style.display = 'block';
  resultsSection.style.display = 'none';

  // Scroll to processing
  processSection.scrollIntoView({ behavior: 'smooth', block: 'center' });

  // Animate processing steps
  await animateProcessing();

  try {
    // Build FormData
    const formData = new FormData();
    formData.append('flowType', selectedFlow);
    formData.append('textContent', textContent);

    uploadedFiles.forEach(f => formData.append('image', f));
    if (audioBlob) formData.append('audio', audioBlob, 'recording.webm');

    const response = await fetch(`${API_BASE}/api/process`, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const result: NexusResponse = await response.json();

    // Hide processing, show results
    processSection.style.display = 'none';
    resultsSection.style.display = 'block';
    resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });

    renderResults(result);
  } catch (err) {
    console.error('Processing error:', err);
    processSection.style.display = 'none';

    // Show inline error
    const resultsSection = $('#results-section') as HTMLElement;
    resultsSection.style.display = 'block';
    resultsSection.innerHTML = `
      <div class="timing-banner" style="border-color: var(--priority-p0);">
        <div class="timing-icon">❌</div>
        <div class="timing-content">
          <span class="timing-label">Processing Error</span>
          <span class="timing-value" style="font-size: 1rem; -webkit-text-fill-color: var(--priority-p0);">
            ${err instanceof Error ? err.message : 'Connection failed'} — Is the backend running on port 3001?
          </span>
        </div>
      </div>
    `;
  } finally {
    btn.disabled = false;
    btn.querySelector('.process-btn-text')!.textContent = '⚡ Process with NexusAI';
  }
}

function shakeElement(el: HTMLElement) {
  el.style.animation = 'none';
  el.offsetHeight; // trigger reflow
  el.style.animation = 'shake 0.4s ease';
  setTimeout(() => { el.style.animation = ''; }, 400);
}

// ============================================================
// Processing Animation
// ============================================================
async function animateProcessing() {
  const container = $('#processing-steps') as HTMLElement;
  container.innerHTML = '';

  const steps = [
    { icon: '📥', name: 'Receiving multimodal input', time: '120ms' },
    { icon: '🔒', name: 'PII Redaction (Cloud DLP)', time: '180ms' },
    { icon: '🎤', name: 'Speech-to-Text transcription', time: '890ms' },
    { icon: '👁️', name: 'Cloud Vision OCR extraction', time: '720ms' },
    { icon: '🧠', name: 'Gemini 1.5 Pro multimodal analysis', time: '1,840ms' },
    { icon: '⚖️', name: 'Vertex AI triage classification', time: '340ms' },
    { icon: '🗺️', name: 'Maps API facility routing', time: '280ms' },
    { icon: '📊', name: 'BigQuery audit logging', time: '150ms' },
  ];

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const el = document.createElement('div');
    el.className = 'process-step';
    el.style.animationDelay = `${i * 0.1}s`;
    el.innerHTML = `
      <span class="step-icon">${step.icon}</span>
      <span class="step-name">${step.name}</span>
      <span class="step-time">${step.time}</span>
    `;
    container.appendChild(el);

    await delay(200 + Math.random() * 150);

    el.classList.add('step-done');
    el.querySelector('.step-icon')!.textContent = '✅';
  }

  await delay(300);
}

// ============================================================
// Render Results
// ============================================================
function renderResults(result: NexusResponse) {
  renderTimingBanner(result);
  renderTriageCard(result);
  renderActionPlan(result);
  renderRouting(result);
  renderFHIR(result);
  renderAuditTimeline(result);
}

function renderTimingBanner(result: NexusResponse) {
  const el = $('#timing-value') as HTMLElement;
  animateCounter(el, result.totalProcessingTimeMs, 'ms');
}

function renderTriageCard(result: NexusResponse) {
  const card = $('#triage-card') as HTMLElement;
  const t = result.triageDecision;
  const priority = t.priority.toLowerCase();

  card.className = `triage-card priority-${priority} scale-in`;

  const circumference = 2 * Math.PI * 30;
  const offset = circumference - (t.confidenceScore * circumference);

  card.innerHTML = `
    <div class="triage-header">
      <div class="triage-priority">
        <span class="priority-badge ${priority}">${t.priority} — ${t.priority === 'P0' ? 'CRITICAL' : t.priority === 'P1' ? 'HIGH' : t.priority === 'P2' ? 'MEDIUM' : 'LOW'}</span>
        <span class="triage-class">${t.classification}</span>
      </div>
      <div class="confidence-meter">
        <div class="confidence-ring">
          <svg viewBox="0 0 72 72">
            <circle cx="36" cy="36" r="30" class="ring-bg"/>
            <circle cx="36" cy="36" r="30" class="ring-fill"
              stroke-dasharray="${circumference}"
              stroke-dashoffset="${offset}"
              style="stroke: ${getPriorityColor(t.priority)}"/>
          </svg>
          <span class="confidence-value">${Math.round(t.confidenceScore * 100)}%</span>
        </div>
        <span class="confidence-label">Confidence</span>
      </div>
    </div>

    <p class="triage-summary">${result.actionPlan.summary}</p>

    <div class="triage-details stagger-children">
      <div class="triage-detail-item">
        <div class="detail-label">Sub-Classification</div>
        <div class="detail-value">${t.subClassification}</div>
      </div>
      <div class="triage-detail-item">
        <div class="detail-label">Response Time</div>
        <div class="detail-value mono">${t.estimatedResponseTime}</div>
      </div>
      <div class="triage-detail-item">
        <div class="detail-label">Risk Factors</div>
        <div class="detail-value">${t.riskFactors.map(r => `<span class="risk-tag">${r}</span>`).join('')}</div>
      </div>
      <div class="triage-detail-item">
        <div class="detail-label">Required Resources</div>
        <div class="detail-value">${t.requiredResources.map(r => `<span class="resource-tag">${r}</span>`).join('')}</div>
      </div>
    </div>
  `;
}

function renderActionPlan(result: NexusResponse) {
  const container = $('#action-plan-content') as HTMLElement;
  const actions = result.actionPlan.recommendedActions;

  container.innerHTML = `
    <div class="stagger-children">
      ${actions.map(a => `
        <div class="action-item ${a.priority.toLowerCase()}">
          <div class="action-title">${a.action}</div>
          <div class="action-meta">
            <span>👤 ${a.assignedTo}</span>
            <span>⏰ ${a.deadline}</span>
            <span class="priority-badge ${a.priority.toLowerCase()}" style="padding:2px 8px;font-size:0.65rem;">${a.priority}</span>
          </div>
        </div>
      `).join('')}
    </div>
    <details style="margin-top: var(--space-md);">
      <summary style="cursor: pointer; color: var(--text-muted); font-size: 0.78rem; font-weight: 500;">
        View Raw Structured Data (JSON)
      </summary>
      <pre style="margin-top: var(--space-sm); padding: var(--space-md); background: var(--bg-input); border-radius: var(--radius-sm); font-family: var(--font-mono); font-size: 0.72rem; color: var(--text-accent); overflow-x: auto; white-space: pre-wrap;">${JSON.stringify(result.actionPlan.structuredData, null, 2)}</pre>
    </details>
  `;

  // Copy button
  const copyBtn = container.closest('.result-panel')?.querySelector('.copy-btn');
  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      navigator.clipboard.writeText(JSON.stringify(result.actionPlan, null, 2));
      (copyBtn as HTMLElement).textContent = '✓ Copied';
      setTimeout(() => { (copyBtn as HTMLElement).textContent = 'Copy JSON'; }, 2000);
    });
  }
}

function renderRouting(result: NexusResponse) {
  const container = $('#routing-content') as HTMLElement;
  const d = result.routedAlert.destination;
  const typeIcons: Record<string, string> = {
    hospital: '🏥', fire_station: '🚒', police: '🚓',
    government_office: '🏛️', field_team: '⛑️', custom: '📍',
  };

  container.innerHTML = `
    <div class="route-destination">
      <span class="route-icon">${typeIcons[d.type] || '📍'}</span>
      <div>
        <div class="route-name">${d.name}</div>
        <div class="route-address">${d.address}</div>
        <div class="route-stats">
          <div class="route-stat">
            <span class="route-stat-label">Distance</span>
            <span class="route-stat-value">${d.distance}</span>
          </div>
          <div class="route-stat">
            <span class="route-stat-label">ETA</span>
            <span class="route-stat-value">${d.eta}</span>
          </div>
          <div class="route-stat">
            <span class="route-stat-label">Contact</span>
            <span class="route-stat-value" style="font-size: 0.82rem;">${d.phone}</span>
          </div>
        </div>
      </div>
    </div>
    <div class="dispatch-status">
      <span class="status-dot"></span>
      Alert ${result.routedAlert.dispatchStatus.toUpperCase()} — ${new Date(result.routedAlert.dispatchedAt).toLocaleTimeString()}
    </div>
  `;
}

function renderFHIR(result: NexusResponse) {
  const panel = $('#fhir-panel') as HTMLElement;
  if (!result.fhirRecord) {
    panel.style.display = 'none';
    return;
  }

  panel.style.display = 'block';
  const container = $('#fhir-content') as HTMLElement;
  const fr = result.fhirRecord;

  let html = '<div class="stagger-children">';

  if (fr.patient) {
    html += `
      <div class="fhir-resource">
        <div class="fhir-type">Patient</div>
        <div class="fhir-detail">
          <strong>${fr.patient.name?.[0]?.given?.join(' ')} ${fr.patient.name?.[0]?.family}</strong> • 
          ${fr.patient.gender} • DOB: ${fr.patient.birthDate || 'Unknown'}
        </div>
      </div>
    `;
  }

  if (fr.observations) {
    fr.observations.forEach(obs => {
      html += `
        <div class="fhir-resource">
          <div class="fhir-type">Observation — ${obs.code.coding[0]?.display}</div>
          <div class="fhir-detail">${obs.valueString || 'N/A'}</div>
        </div>
      `;
    });
  }

  if (fr.medications) {
    fr.medications.forEach(med => {
      html += `
        <div class="fhir-resource">
          <div class="fhir-type">MedicationRequest</div>
          <div class="fhir-detail">
            <strong>${med.medicationCodeableConcept.text}</strong>
            ${med.dosageInstruction ? `<br/><em>${med.dosageInstruction[0]?.text}</em>` : ''}
          </div>
        </div>
      `;
    });
  }

  html += `
    <div style="margin-top: var(--space-md);">
      <span class="fhir-badge" style="background: ${fr.validated ? 'rgba(16, 185, 129, 0.08)' : 'rgba(239, 68, 68, 0.08)'}; color: ${fr.validated ? 'var(--accent-emerald)' : 'var(--priority-p0)'}; border-color: ${fr.validated ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)'};">
        ${fr.validated ? '✓ FHIR R4 Validated' : '✗ Validation Failed'}
      </span>
    </div>
  </div>`;

  container.innerHTML = html;
}

function renderAuditTimeline(result: NexusResponse) {
  const container = $('#audit-timeline') as HTMLElement;
  const steps = result.auditTrail.steps;

  container.innerHTML = steps.map((step, i) => `
    <div class="audit-step ${step.status}" style="animation-delay: ${i * 0.08}s">
      <span class="audit-step-name">${step.stepName}</span>
      <span class="audit-step-service">${step.service}</span>
      <span class="audit-step-detail">${step.details}</span>
      <span class="audit-step-duration">${step.durationMs}ms</span>
    </div>
  `).join('');
}

// ============================================================
// Analytics Dashboard
// ============================================================
async function loadAnalytics() {
  try {
    const res = await fetch(`${API_BASE}/api/analytics`);
    if (!res.ok) throw new Error('Analytics fetch failed');
    const data: AnalyticsData = await res.json();
    renderAnalytics(data);
  } catch {
    renderAnalyticsFallback();
  }
}

function renderAnalytics(data: AnalyticsData) {
  const container = $('#analytics-dashboard') as HTMLElement;

  // Calculate max for bar chart
  const maxCount = Math.max(...data.last24Hours.map(h => h.count));

  container.innerHTML = `
    <!-- Stat Cards -->
    <div class="analytics-card hover-lift">
      <div class="analytics-label">Total Requests</div>
      <div class="analytics-value">${data.totalRequests.toLocaleString()}</div>
      <div class="analytics-sub">All-time processed inputs</div>
    </div>
    <div class="analytics-card hover-lift">
      <div class="analytics-label">Avg Response Time</div>
      <div class="analytics-value">${(data.avgResponseTimeMs / 1000).toFixed(1)}s</div>
      <div class="analytics-sub">p95: ${(data.p95ResponseTimeMs / 1000).toFixed(1)}s</div>
    </div>
    <div class="analytics-card hover-lift">
      <div class="analytics-label">Critical (P0) Alerts</div>
      <div class="analytics-value">${data.triageDistribution.P0}</div>
      <div class="analytics-sub">Immediate intervention required</div>
    </div>
    <div class="analytics-card hover-lift">
      <div class="analytics-label">Active Services</div>
      <div class="analytics-value">7</div>
      <div class="analytics-sub">All microservices operational</div>
    </div>

    <!-- Flow Distribution -->
    <div class="analytics-card wide hover-lift">
      <div class="analytics-label">Requests by Flow Type</div>
      <div class="donut-container">
        <svg class="donut-chart" viewBox="0 0 42 42">
          <circle cx="21" cy="21" r="15.9" fill="none" stroke="rgba(99,102,241,0.1)" stroke-width="5"/>
          ${generateDonutSegments(data.byFlow)}
        </svg>
        <div class="donut-legend">
          <div class="legend-item">
            <span class="legend-dot" style="background: var(--priority-p0);"></span>
            Medical — ${data.byFlow.medical}
          </div>
          <div class="legend-item">
            <span class="legend-dot" style="background: var(--priority-p1);"></span>
            Disaster — ${data.byFlow.disaster}
          </div>
          <div class="legend-item">
            <span class="legend-dot" style="background: var(--accent-cyan);"></span>
            Civic — ${data.byFlow.civic}
          </div>
        </div>
      </div>
    </div>

    <!-- Triage Distribution -->
    <div class="analytics-card wide hover-lift">
      <div class="analytics-label">Triage Distribution</div>
      <div class="bar-chart">
        ${Object.entries(data.triageDistribution).map(([key, val]) => {
          const height = (val / Math.max(...Object.values(data.triageDistribution))) * 100;
          const colors: Record<string, string> = { P0: 'var(--priority-p0)', P1: 'var(--priority-p1)', P2: 'var(--priority-p2)', P3: 'var(--priority-p3)', P4: 'var(--priority-p4)' };
          return `<div class="bar" style="height: ${height}%; background: ${colors[key] || 'var(--accent-indigo)'};" title="${key}: ${val}"></div>`;
        }).join('')}
      </div>
      <div style="display: flex; justify-content: space-around; margin-top: 6px; font-size: 0.68rem; color: var(--text-muted); font-family: var(--font-mono);">
        ${Object.keys(data.triageDistribution).map(k => `<span>${k}</span>`).join('')}
      </div>
    </div>

    <!-- 24h Activity -->
    <div class="analytics-card wide hover-lift">
      <div class="analytics-label">Last 24 Hours Activity</div>
      <div class="bar-chart">
        ${data.last24Hours.map(h => {
          const height = (h.count / maxCount) * 100;
          return `<div class="bar default" style="height: ${height}%;" title="${h.hour}:00 — ${h.count} requests"></div>`;
        }).join('')}
      </div>
    </div>

    <!-- Recent Activity -->
    <div class="analytics-card wide hover-lift">
      <div class="analytics-label">Recent Activity</div>
      <div class="activity-feed">
        ${data.recentActivity.map(a => `
          <div class="activity-item">
            <span class="activity-priority ${a.priority}">${a.priority}</span>
            <span class="activity-flow">${a.flow}</span>
            <span class="activity-summary">${a.summary}</span>
            <span class="activity-time">${a.time}</span>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function renderAnalyticsFallback() {
  const container = $('#analytics-dashboard') as HTMLElement;
  container.innerHTML = `
    <div class="analytics-card" style="grid-column: 1/-1; text-align: center; padding: var(--space-3xl);">
      <div style="font-size: 2rem; margin-bottom: var(--space-md);">📊</div>
      <div class="analytics-label" style="margin-bottom: var(--space-sm);">Analytics Unavailable</div>
      <div class="analytics-sub">Start the backend server to load analytics data</div>
    </div>
  `;
}

function generateDonutSegments(byFlow: { medical: number; disaster: number; civic: number }): string {
  const total = byFlow.medical + byFlow.disaster + byFlow.civic;
  const circumference = 2 * Math.PI * 15.9;

  let offset = 0;
  const segments: string[] = [];

  const items = [
    { value: byFlow.medical, color: 'var(--priority-p0)' },
    { value: byFlow.disaster, color: 'var(--priority-p1)' },
    { value: byFlow.civic, color: 'var(--accent-cyan)' },
  ];

  items.forEach(item => {
    const pct = item.value / total;
    const dashLength = pct * circumference;
    const gap = circumference - dashLength;
    segments.push(`<circle cx="21" cy="21" r="15.9" fill="none" stroke="${item.color}" stroke-width="5"
      stroke-dasharray="${dashLength} ${gap}" stroke-dashoffset="-${offset}" transform="rotate(-90 21 21)"/>`);
    offset += dashLength;
  });

  return segments.join('');
}

// ============================================================
// Utilities
// ============================================================
function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getPriorityColor(priority: Priority): string {
  const colors: Record<Priority, string> = {
    P0: 'var(--priority-p0)',
    P1: 'var(--priority-p1)',
    P2: 'var(--priority-p2)',
    P3: 'var(--priority-p3)',
    P4: 'var(--priority-p4)',
  };
  return colors[priority];
}

function animateCounter(el: HTMLElement, target: number, suffix: string) {
  const duration = 1200;
  const start = performance.now();

  function update(now: number) {
    const elapsed = now - start;
    const progress = Math.min(elapsed / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3); // ease-out cubic
    const current = Math.round(eased * target);
    el.textContent = `${current.toLocaleString()}${suffix}`;
    if (progress < 1) requestAnimationFrame(update);
  }
  requestAnimationFrame(update);
}
