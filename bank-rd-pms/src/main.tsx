import { createRoot } from 'react-dom/client';
import App from './App';
import { createDataSource } from './data';
import { ConfigErrorPage } from './pages/errors/Errors';
import './styles/tokens.css';
import './styles/global.css';

const container = document.getElementById('root');
if (container) {
  let dataSource = null;
  let configError: string | null = null;
  try {
    dataSource = createDataSource();
  } catch (error) {
    configError = error instanceof Error ? error.message : '数据源配置错误';
  }
  createRoot(container).render(
    configError ? <ConfigErrorPage message={configError} /> : <App dataSource={dataSource!} />,
  );
}
