// Naming for the automatic snapshot Reset takes before clearing a project.
// The timestamp leads so History sorts and reads chronologically; the splice
// name is appended when there is one, to make an entry recognisable.

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatSaveStamp(date: Date = new Date()): string {
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    ` ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

export function autoSaveName(spliceName?: string | null, date: Date = new Date()): string {
  const stamp = formatSaveStamp(date);
  const label = spliceName?.trim();
  return label ? `${stamp} — ${label}` : stamp;
}

// ---------------------------------------------------------------------------
// Project name
//
// The header shows the name of the project that is currently open, and every
// change auto-saves over the stored project of that name. A brand new project
// gets a date/time stamp as its generic name until the user renames it.
// ---------------------------------------------------------------------------

export function projectNameKey(mode: "fiber" | "copper"): string {
  return `projectName-${mode}`;
}

/** Generic name given to a project that has never been named: date and time. */
export function newProjectName(date: Date = new Date()): string {
  return formatSaveStamp(date);
}

export function readProjectName(mode: "fiber" | "copper"): string {
  return localStorage.getItem(projectNameKey(mode))?.trim() ?? "";
}

export function writeProjectName(mode: "fiber" | "copper", name: string): void {
  const trimmed = name.trim();
  if (trimmed) {
    localStorage.setItem(projectNameKey(mode), trimmed);
  } else {
    localStorage.removeItem(projectNameKey(mode));
  }
}

/** Strips a trailing .json so an opened file maps onto a project name. */
export function projectNameFromFile(fileName: string): string {
  return fileName.replace(/\.json$/i, "").trim();
}
