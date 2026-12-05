export const progressDisciplines = ['AV', 'IT', 'LED', 'Lighting', 'Audio', 'HSE', 'Construction', 'Interior design', 'Architecture', 'Civil', 'Electrical', 'HVAC'];
export const teamDisciplines = ['General', 'Project management', ...progressDisciplines, 'Site', 'Review'];
export const progressStatuses = ['Not started', 'In progress', 'Blocked', 'Ready for review', 'Complete'];

export function progressInput(value) {
  if (!value || !progressDisciplines.includes(value.discipline) || !progressStatuses.includes(value.status) ||
      !Number.isInteger(value.percent) || value.percent < 0 || value.percent > 100 || !['team', 'reviewers'].includes(value.visibility) ||
      typeof value.note !== 'string' || value.note.trim().length === 0 || value.note.length > 2000) {
    throw new Error('Choose a discipline and status, enter a whole percentage from 0 to 100, and add an update.');
  }
  if ((value.status === 'Complete') !== (value.percent === 100)) throw new Error('Use Complete with 100% and a different status for earlier progress.');
  if (value.status === 'Not started' && value.percent !== 0) throw new Error('Use 0% for a discipline that has not started.');
  const date = value.due ?? '';
  if (typeof date !== 'string' || (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date))) throw new Error('Enter a valid target date.');
  return { discipline: value.discipline, status: value.status, percent: value.percent, visibility: value.visibility, note: value.note.trim(), due: date };
}

export function currentProgress(entries) {
  const latest = new Map();
  for (const entry of entries) if (!latest.has(entry.discipline)) latest.set(entry.discipline, entry);
  return progressDisciplines.flatMap(discipline => latest.has(discipline) ? [latest.get(discipline)] : []);
}

export function progressCsv(entries) {
  const rows = [['Discipline', 'Status', 'Progress (%)', 'Visibility', 'Target date', 'Updated by', 'Updated at', 'Update'],
    ...currentProgress(entries).map(row => [row.discipline, row.status, row.percent, row.visibility, row.due, row.author, row.createdAt, row.note])];
  return rows.map(row => row.map(value => {
    let cell = String(value ?? '');
    if (typeof value === 'string' && /^[\s]*[=+\-@]/.test(cell)) cell = "'" + cell;
    return '"' + cell.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n') + '\r\n';
}
