import { createContext, useContext } from 'react';
import type { ProjectDetail } from '../data/contracts';

export interface ProjectContextValue {
  projectId: string;
  projectName: string;
  project: ProjectDetail;
}

export const ProjectContext = createContext<ProjectContextValue | null>(null);

export function useProjectContext(): ProjectContextValue | null {
  return useContext(ProjectContext);
}
