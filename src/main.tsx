import { installLocalApi } from './localServer';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

installLocalApi();

createRoot(document.getElementById('root')!).render(<App />);
