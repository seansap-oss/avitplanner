export const reviewChecks = [
  { id: 'source', title: 'Controlling floor plan', evidence: 'Record the architect or owner reference and the revision you checked.' },
  { id: 'scale', title: 'Measured dimensions and scale', evidence: 'Record the measured source or survey and its reference dimensions.' },
  { id: 'circulation', title: 'Visitor route and proposed exit', evidence: 'Record the review of Zones A–G and the professional decision on the theatre aisle and exterior exit.' },
  { id: 'installation', title: 'Ceiling, equipment and service routes', evidence: 'Record the coordinated source for mounting heights, services and cable pathways.' },
  { id: 'handoff', title: 'Pilot sign-off', evidence: 'Record the approving owner or reviewer, date and issued drawing version.' }
];
export const reviewStatuses = [['pending', 'Evidence pending'], ['review', 'In review'], ['verified', 'Evidence reviewed']];

export function validatePilotReview(input) {
  if (input === undefined || input === null) return {};
  if (typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid pilot review.');
  const result = {};
  for (const { id } of reviewChecks) {
    if (!Object.hasOwn(input, id)) continue;
    const { status, evidence } = input[id] ?? {};
    if (!reviewStatuses.some(([key]) => key === status) || typeof evidence !== 'string' || evidence.length > 2000) throw new Error('Enter a valid status and evidence for each review item.');
    if (status === 'verified' && !evidence.trim()) throw new Error('Add the evidence reference before marking an item reviewed.');
    result[id] = { status, evidence: evidence.trim() };
  }
  return result;
}

export function acceptanceReport(project, revision) {
  const checks = validatePilotReview(project.directory?.pilotReview);
  const verified = Object.values(checks).filter(entry => entry.status === 'verified').length;
  const format = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
  const report = [
    project.name + ' · Pilot review',
    'Generated ' + format.format(new Date()) + ' IST',
    'Drawing ' + revision + ' · ' + (project.drawing.scale ? 'Calibrated' : 'Provisional / not to scale'),
    verified + ' of ' + reviewChecks.length + ' checks have recorded evidence marked reviewed.',
    ''
  ];
  for (const item of reviewChecks) {
    const entry = checks[item.id];
    report.push(item.title, (reviewStatuses.find(([status]) => status === entry?.status) ?? reviewStatuses[0])[1], entry?.evidence || 'Evidence still to be added.', '');
  }
  return report.join('\n');
}
