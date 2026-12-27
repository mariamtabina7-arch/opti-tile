// نقطة تشغيل تطبيق React الأساسية وربطه بعنصر root داخل صفحة HTML
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'

// عرض المكون الرئيسي App داخل وضع StrictMode لاكتشاف الأخطاء أثناء التطوير
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
)
