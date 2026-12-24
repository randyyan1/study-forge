/**
 * Cross-platform Study Forge data folder.
 * Windows keeps OneDrive\Documents\StudyForge Data.
 * macOS prefers OneDrive under Library/CloudStorage, then ~/OneDrive, then ~/Documents.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function studyForgeHome() {
  return process.env.HOME || process.env.USERPROFILE || os.homedir();
}

export function studyForgeDataRoot() {
  if (process.env.SF_DATA_DIR) return path.resolve(process.env.SF_DATA_DIR);
  const home = studyForgeHome();
  if (process.platform === 'win32') {
    const profile = process.env.USERPROFILE || home;
    return path.join(profile, 'OneDrive', 'Documents', 'StudyForge Data');
  }
  const cloud = path.join(home, 'Library', 'CloudStorage');
  try {
    if (fs.existsSync(cloud)) {
      const hit = fs.readdirSync(cloud).find(name => /^OneDrive/i.test(name));
      if (hit) return path.join(cloud, hit, 'Documents', 'StudyForge Data');
    }
  } catch (_) {}
  if (fs.existsSync(path.join(home, 'OneDrive'))) {
    return path.join(home, 'OneDrive', 'Documents', 'StudyForge Data');
  }
  return path.join(home, 'Documents', 'StudyForge Data');
}

export function studyForgeJournalDir() {
  return path.join(studyForgeDataRoot(), 'journal-10y');
}
