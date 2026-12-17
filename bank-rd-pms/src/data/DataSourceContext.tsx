import { createContext, useContext, type ReactNode } from 'react';
import type { DataSource } from './contracts';

const DataSourceContext = createContext<DataSource | null>(null);

export function DataSourceProvider({ dataSource, children }: { dataSource: DataSource; children: ReactNode }) {
  return <DataSourceContext.Provider value={dataSource}>{children}</DataSourceContext.Provider>;
}

export function useDataSource(): DataSource {
  const value = useContext(DataSourceContext);
  if (!value) throw new Error('DataSourceProvider 未初始化');
  return value;
}
