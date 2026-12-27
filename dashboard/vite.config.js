// إعدادات أداة Vite لتجميع وتشغيل مشروع React
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// تفعيل إضافة React لمعالجة ملفات JSX
export default defineConfig({
  plugins: [react()],
})
