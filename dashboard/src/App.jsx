// استيراد أدوات React الأساسية لإدارة الحالة والتأثيرات والذاكرة
import { useEffect, useState, useMemo, useRef, useCallback } from 'react'
// استيراد دالة الاتصال بقاعدة بيانات Supabase
import { createClient } from '@supabase/supabase-js'

// إعدادات الاتصال بمشروع Supabase واسم الجدول
const SUPABASE_URL = 'https://qeeykiaiffxyycwdvvaz.supabase.co'
const SUPABASE_ANON_KEY = 'sb_publishable_-QFn0LD0nDHTUaMeWbBakQ_sjDGZBnI'
const TABLE_NAME = 'Opti-tile'

// إنشاء عميل Supabase للتعامل مع البيانات والتحديث اللحظي
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

// أسماء المفاتيح المستخدمة لحفظ الإعدادات محليًا داخل متصفح الجهاز (localStorage)
const STORAGE_KEYS = {
  cache: 'opti_tile_cache',
  camUrl: 'opti_tile_cam_url',
  batches: 'opti_tile_batches',
  tileBatchMap: 'opti_tile_tile_batch_map',
  activeBatchId: 'opti_tile_active_batch_id',
  alertThreshold: 'opti_tile_alert_threshold',
  confThreshold: 'opti_tile_conf_threshold',
}

// دالة آمنة لقراءة البيانات المحفوظة في المتصفح مع قيمة بديلة لو حصل خطأ
function safeReadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

// دالة آمنة لحفظ البيانات في المتصفح وتجاهل أخطاء امتلاء المساحة أو التصفح الخفي
function safeWriteJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // تجاهل الخطأ لو التخزين المحلي مقفول
  }
}

// دالة لتنفيذ طلب الشبكة مع مهلة زمنية (8 ثواني افتراضيًا) عشان الموقع ميعلقش
function fetchWithTimeout(promiseFn, ms = 8000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Connection timed out (8s). Check network or Supabase project status.'))
    }, ms)
    Promise.resolve()
      .then(promiseFn)
      .then(
        (res) => { clearTimeout(timer); resolve(res) },
        (err) => { clearTimeout(timer); reject(err) }
      )
  })
}

// مكون لعرض صور البلاط مع إعادة المحاولة تلقائيًا 3 مرات لو التحميل فشل
function TileImage({ src, alt }) {
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const timerRef = useRef(null)

  // تصفير عداد المحاولات كل ما رابط الصورة يتغير
  useEffect(() => {
    setAttempt(0)
    setFailed(false)
    setRetrying(false)
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [src])

  // التعامل مع فشل تحميل الصورة وجدولة إعادة المحاولة أو إظهار زر التحميل اليدوي
  const handleError = () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    if (attempt < 3) {
      setRetrying(true)
      const delay = 1000 * (attempt + 1) + Math.floor(Math.random() * 600)
      timerRef.current = setTimeout(() => {
        setAttempt((a) => a + 1)
        setRetrying(false)
      }, delay)
    } else {
      setFailed(true)
      setRetrying(false)
    }
  }

  // إضافة رقم المحاولة للرابط لتجنب نسخة الكاش الفاشلة في المتصفح
  const finalSrc =
    attempt > 0 && !src.includes('?') && !src.includes('#')
      ? `${src}?r=${attempt}`
      : src

  // واجهة البديل لو كل المحاولات التلقائية فشلت
  if (failed) {
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '6px',
          color: '#888',
          padding: '8px',
        }}
      >
        <span style={{ fontSize: '11px', letterSpacing: '0.4px' }}>Load Failed</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setFailed(false)
            setAttempt((a) => a + 1)
          }}
          style={{
            background: '#232328',
            color: '#3ecf8e',
            border: '1px solid #355447',
            borderRadius: '6px',
            padding: '3px 10px',
            fontSize: '11px',
            cursor: 'pointer',
          }}
        >
          Reload
        </button>
      </div>
    )
  }

  // رسالة انتظار بسيطة أثناء إعادة تحميل الصورة
  if (retrying) {
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#777',
          fontSize: '11px',
        }}
      >
        Loading...
      </div>
    )
  }

  // عنصر الصورة الفعلي
  return (
    <img
      key={attempt}
      src={finalSrc}
      alt={alt}
      loading={attempt === 0 ? 'lazy' : 'eager'}
      decoding="async"
      onError={handleError}
      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
    />
  )
}

// المكون الرئيسي للداشبورد
export default function App() {
  // حالات البيانات الأساسية والاتصال والفلاتر وطريقة العرض
  const [rows, setRows] = useState([])
  const [status, setStatus] = useState('Connecting...')
  const [syncError, setSyncError] = useState('')
  const [filterStatus, setFilterStatus] = useState('All')
  const [filterDefect, setFilterDefect] = useState('All')
  const [minConf, setMinConf] = useState(0)
  const [sortBy, setSortBy] = useState('newest')
  const [search, setSearch] = useState('')
  const [viewMode, setViewMode] = useState('cards')
  const [selectedTile, setSelectedTile] = useState(null)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [toast, setToast] = useState(null)

  // إعدادات حدود التنبيه (العيب 20% والثقة/الإضاءة 50%) وإعدادات الكاميرا المباشرة
  const [alertThreshold, setAlertThreshold] = useState(() => safeReadJSON(STORAGE_KEYS.alertThreshold, 20))
  const [confWarnThreshold, setConfWarnThreshold] = useState(() => safeReadJSON(STORAGE_KEYS.confThreshold, 50))
  const [showCamera, setShowCamera] = useState(false)
  const [cameraUrl, setCameraUrl] = useState(() => {
    try { return localStorage.getItem(STORAGE_KEYS.camUrl) || '' } catch { return '' }
  })
  const [busyAction, setBusyAction] = useState(false)

  // حالات نظام الدفعات (Batch Mode) المحفوظة محليًا والمتوافقة مع عمود batch_id لو اتضاف للجدول
  const [batches, setBatches] = useState(() => safeReadJSON(STORAGE_KEYS.batches, []))
  const [tileBatchMap, setTileBatchMap] = useState(() => safeReadJSON(STORAGE_KEYS.tileBatchMap, {}))
  const [activeBatchId, setActiveBatchId] = useState(() => {
    try { return localStorage.getItem(STORAGE_KEYS.activeBatchId) || '' } catch { return '' }
  })
  const [selectedBatchFilter, setSelectedBatchFilter] = useState('All')
  const [showNewBatchForm, setShowNewBatchForm] = useState(false)
  const [newBatchName, setNewBatchName] = useState('')

  // حالات التكبير (Zoom) داخل نافذة عرض تفاصيل الصورة
  const [zoomed, setZoomed] = useState(false)
  const [zoomOrigin, setZoomOrigin] = useState('50% 50%')

  // مراجع (Refs) للوصول لأحدث قيمة للصوت والدفعة النشطة داخل قناة Realtime
  const soundRef = useRef(soundEnabled)
  soundRef.current = soundEnabled
  const activeBatchIdRef = useRef(activeBatchId)
  activeBatchIdRef.current = activeBatchId
  const toastTimerRef = useRef(null)

  // حفظ تغييرات الدفعات وحدود التنبيه تلقائيًا في localStorage
  useEffect(() => { safeWriteJSON(STORAGE_KEYS.batches, batches) }, [batches])
  useEffect(() => { safeWriteJSON(STORAGE_KEYS.tileBatchMap, tileBatchMap) }, [tileBatchMap])
  useEffect(() => {
    try {
      if (activeBatchId) localStorage.setItem(STORAGE_KEYS.activeBatchId, activeBatchId)
      else localStorage.removeItem(STORAGE_KEYS.activeBatchId)
    } catch {
      // تجاهل خطأ التخزين المحلي
    }
  }, [activeBatchId])
  useEffect(() => { safeWriteJSON(STORAGE_KEYS.alertThreshold, alertThreshold) }, [alertThreshold])
  useEffect(() => { safeWriteJSON(STORAGE_KEYS.confThreshold, confWarnThreshold) }, [confWarnThreshold])

  // تنظيف مؤقت الإشعار المنبثق عند إغلاق المكون
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  // دالة لإصدار صوت تنبيه عبر المتصفح (نغمة حادة للمعيب وهادئة للسليم)
  const playAlertBeep = (isDefective) => {
    if (!soundRef.current) return
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)()
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = isDefective ? 'sawtooth' : 'sine'
      osc.frequency.setValueAtTime(isDefective ? 420 : 880, ctx.currentTime)
      gain.gain.setValueAtTime(0.08, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start()
      osc.stop(ctx.currentTime + 0.25)
    } catch {
      // المتصفح ممكن يمنع الصوت قبل أول تفاعل من المستخدم
    }
  }

  // دالة لإظهار إشعار صغير مؤقت أسفل الشاشة لمدة 4 ثواني
  const showToast = useCallback((msg, type = 'info') => {
    setToast({ msg, type })
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(null), 4000)
  }, [])

  // دالة جلب أحدث 500 سجل من Supabase مع حفظ نسخة احتياطية للعمل أوفلاين
  const fetchData = useCallback(async () => {
    setStatus('Syncing...')
    setSyncError('')
    try {
      const { data, error } = await fetchWithTimeout(
        () => supabase
          .from(TABLE_NAME)
          .select('*')
          .order('id', { ascending: false })
          .limit(500),
        8000
      )

      if (error) throw error
      const records = data || []
      setRows(records)
      safeWriteJSON(STORAGE_KEYS.cache, records)
      setStatus('Live')
      setSyncError('')
    } catch (err) {
      const errMsg = err?.message || 'Unable to reach Supabase.'
      setSyncError(errMsg)
      const cached = safeReadJSON(STORAGE_KEYS.cache, null)
      if (Array.isArray(cached) && cached.length > 0) {
        setRows(cached)
        setStatus('Offline (Cached)')
      } else {
        setStatus('Offline (No Cache)')
      }
    }
  }, [])

  // تشغيل جلب البيانات أول ما الصفحة تفتح والاشتراك في التحديث اللحظي (Realtime)
  useEffect(() => {
    fetchData()

    const channel = supabase
      .channel('opti-tile-realtime-final')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: TABLE_NAME }, (payload) => {
        const newTile = payload.new
        const currentBatch = activeBatchIdRef.current
        if (currentBatch && newTile?.id !== undefined && !newTile.batch_id) {
          setTileBatchMap(prev => ({ ...prev, [newTile.id]: currentBatch }))
        }
        const isDef = newTile?.status?.toLowerCase() === 'defective'
        playAlertBeep(isDef)
        showToast(
          isDef
            ? `New Defect #${newTile.id}: ${newTile.defect_type || 'Defect'} (${newTile.confidence}%)`
            : `Clean Tile #${newTile.id} Passed Inspection`,
          isDef ? 'danger' : 'success'
        )
        fetchData()
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: TABLE_NAME }, () => fetchData())
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: TABLE_NAME }, () => fetchData())
      .subscribe()

    // إلغاء الاشتراك عند إغلاق الصفحة لمنع تسريب الذاكرة
    return () => {
      supabase.removeChannel(channel)
    }
  }, [fetchData, showToast])

  // دوال مساعدة لربط كل بلاطة باسم الدفعة الخاصة بها
  const getTileBatchId = useCallback((tile) => {
    if (!tile) return ''
    if (tile.batch_id) return String(tile.batch_id)
    if (tile.id !== undefined && tileBatchMap[tile.id]) return tileBatchMap[tile.id]
    return ''
  }, [tileBatchMap])

  const getBatchNameById = useCallback((id) => {
    if (!id) return ''
    const found = batches.find(b => b.id === id)
    return found ? found.name : id
  }, [batches])

  // استخراج الدفعة النشطة للتسجيل والدفعة المختارة حاليًا للعرض
  const activeBatchObj = useMemo(
    () => batches.find(b => b.id === activeBatchId) || null,
    [batches, activeBatchId]
  )

  const selectedBatchObj = useMemo(
    () => batches.find(b => b.id === selectedBatchFilter) || null,
    [batches, selectedBatchFilter]
  )

  // حساب عدد البلاطات المسجلة داخل كل دفعة
  const batchCounts = useMemo(() => {
    const counts = {}
    rows.forEach(r => {
      const bId = getTileBatchId(r)
      if (bId) counts[bId] = (counts[bId] || 0) + 1
    })
    return counts
  }, [rows, getTileBatchId])

  // بدء تسجيل دفعة جديدة
  const handleStartBatch = (e) => {
    e?.preventDefault()
    const cleanName = newBatchName.trim() || `Batch #${batches.length + 1}`
    const newBatch = {
      id: `batch-${Date.now()}`,
      name: cleanName,
      createdAt: new Date().toISOString()
    }
    setBatches(prev => [newBatch, ...prev])
    setActiveBatchId(newBatch.id)
    setSelectedBatchFilter(newBatch.id)
    setNewBatchName('')
    setShowNewBatchForm(false)
    showToast(`Started recording batch "${cleanName}"`, 'success')
  }

  // إيقاف تسجيل الدفعة الحالية
  const handleEndBatch = () => {
    if (!activeBatchObj) return
    const endedName = activeBatchObj.name
    setActiveBatchId('')
    showToast(`Closed batch "${endedName}"`, 'info')
  }

  // حذف اسم الدفعة محليًا فقط بدون المساس بصفوف قاعدة البيانات
  const handleDeleteBatch = (batchId) => {
    const target = batches.find(b => b.id === batchId)
    if (!target) return
    if (!window.confirm(`Remove batch label "${target.name}"? (Tiles stay safe in database.)`)) return
    setBatches(prev => prev.filter(b => b.id !== batchId))
    setTileBatchMap(prev => {
      const next = { ...prev }
      Object.keys(next).forEach(k => {
        if (next[k] === batchId) delete next[k]
      })
      return next
    })
    if (activeBatchId === batchId) setActiveBatchId('')
    if (selectedBatchFilter === batchId) setSelectedBatchFilter('All')
    showToast(`Removed batch label "${target.name}"`, 'info')
  }

  // نقل بلاطة معينة لدفعة أخرى أو إلغاء ربطها بأي دفعة
  const handleAssignTileBatch = (tile, batchId) => {
    if (tile._isDemo) {
      const updated = { ...tile, batch_id: batchId || undefined }
      setRows(prev => prev.map(r => (r.id === tile.id ? updated : r)))
      setSelectedTile(updated)
      showToast(batchId ? `Demo Tile #${tile.id} moved to ${getBatchNameById(batchId)}` : `Demo Tile #${tile.id} unassigned`, 'info')
      return
    }
    setTileBatchMap(prev => {
      const next = { ...prev }
      if (batchId) next[tile.id] = batchId
      else delete next[tile.id]
      return next
    })
    showToast(batchId ? `Tile #${tile.id} assigned to "${getBatchNameById(batchId)}"` : `Tile #${tile.id} removed from batch`, 'success')
  }

  // وضع التجربة (Demo): يضيف بلاطة وهمية محليًا فقط بدون ما يكتب أي حاجة في Supabase
  const triggerDemoTile = () => {
    const isDef = Math.random() > 0.35
    const sampleDefects = ['line', 'hole', 'edge-chipping', 'line + edge-chipping']
    const maxId = rows.reduce((m, r) => Math.max(m, Number(r.id) || 0), 200)
    const fakeTile = {
      id: maxId + 1,
      created_at: new Date().toISOString(),
      status: isDef ? 'Defective' : 'Good',
      defect_type: isDef ? sampleDefects[Math.floor(Math.random() * sampleDefects.length)] : 'None',
      confidence: isDef ? Number((35 + Math.random() * 60).toFixed(2)) : 0,
      image_url: 'EMPTY',
      batch_id: activeBatchId || undefined,
      _isDemo: true
    }
    setRows(prev => [fakeTile, ...prev])
    playAlertBeep(isDef)
    showToast(
      isDef
        ? `[DEMO] Defect #${fakeTile.id}: ${fakeTile.defect_type} (${fakeTile.confidence}%)`
        : `[DEMO] Clean Tile #${fakeTile.id} Passed`,
      isDef ? 'danger' : 'success'
    )
  }

  // تعديل حالة البلاطة يدويًا (سليم <-> معيب) في قاعدة البيانات
  const handleToggleStatus = async (tile) => {
    const nextStatus = tile.status?.toLowerCase() === 'good' ? 'Defective' : 'Good'
    if (tile._isDemo) {
      const updated = { ...tile, status: nextStatus }
      setRows(prev => prev.map(r => (r.id === tile.id ? updated : r)))
      setSelectedTile(updated)
      showToast(`Updated Demo Tile #${tile.id} to ${nextStatus}`, 'success')
      return
    }
    setBusyAction(true)
    const { error } = await supabase
      .from(TABLE_NAME)
      .update({ status: nextStatus })
      .eq('id', tile.id)

    setBusyAction(false)
    if (error) {
      showToast('Update failed: ' + error.message, 'danger')
    } else {
      const updated = { ...tile, status: nextStatus }
      setRows(prev => prev.map(r => (r.id === tile.id ? updated : r)))
      setSelectedTile(updated)
      showToast(`Tile #${tile.id} marked as ${nextStatus}`, 'success')
    }
  }

  // حذف سجل البلاطة نهائيًا من جدول Supabase (ومن القائمة محليًا)
  const handleDeleteTile = async (tile) => {
    if (!window.confirm(`Delete Tile #${tile.id} permanently?`)) return
    if (tile._isDemo) {
      setRows(prev => prev.filter(r => r.id !== tile.id))
      setSelectedTile(null)
      showToast(`Deleted Demo Tile #${tile.id}`, 'info')
      return
    }
    setBusyAction(true)
    const { error } = await supabase.from(TABLE_NAME).delete().eq('id', tile.id)
    setBusyAction(false)
    if (error) {
      showToast('Delete failed: ' + error.message, 'danger')
    } else {
      setRows(prev => prev.filter(r => r.id !== tile.id))
      setTileBatchMap(prev => {
        if (!prev[tile.id]) return prev
        const next = { ...prev }
        delete next[tile.id]
        return next
      })
      setSelectedTile(null)
      showToast(`Tile #${tile.id} deleted`, 'info')
    }
  }

  // تصفية السجلات حسب الدفعة المختارة قبل حساب الإحصائيات
  const batchRows = useMemo(() => {
    if (selectedBatchFilter === 'All') return rows
    return rows.filter(r => getTileBatchId(r) === selectedBatchFilter)
  }, [rows, selectedBatchFilter, getTileBatchId])

  // تأمين قيم حدود التنبيه عشان تفضل أرقام موجبة صالحة
  const safeAlertLimit = Number(alertThreshold) > 0 ? Number(alertThreshold) : 20
  const safeConfLimit = Number(confWarnThreshold) > 0 ? Number(confWarnThreshold) : 50

  // حساب كل الإحصائيات وتوزيع العيوب والثقة والأيام
  const stats = useMemo(() => {
    const total = batchRows.length
    const defective = batchRows.filter(r => r.status?.toLowerCase() === 'defective')
    const good = batchRows.filter(r => r.status?.toLowerCase() === 'good')
    const unknownCount = Math.max(total - defective.length - good.length, 0)

    const passRate = total ? ((good.length / total) * 100).toFixed(1) : '0.0'
    const defectRate = total ? ((defective.length / total) * 100).toFixed(1) : '0.0'
    const avgConf = defective.length
      ? (defective.reduce((acc, r) => acc + (Number(r.confidence) || 0), 0) / defective.length).toFixed(1)
      : '0.0'

    // فحص صحة الثقة لاكتشاف مشاكل الإضاءة أو وضوح العدسة
    const defectiveWithConf = defective.filter(r => Number(r.confidence) > 0)
    const recentDefects = [...defectiveWithConf]
      .sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0))
      .slice(0, 3)
    const recentAvgConf = recentDefects.length
      ? (recentDefects.reduce((acc, r) => acc + Number(r.confidence), 0) / recentDefects.length).toFixed(1)
      : '0.0'
    const overallDefConfAvg = defectiveWithConf.length
      ? (defectiveWithConf.reduce((acc, r) => acc + Number(r.confidence), 0) / defectiveWithConf.length).toFixed(1)
      : '0.0'
    const lowConfStreak =
      recentDefects.length === 3 &&
      recentDefects.every(r => Number(r.confidence) < safeConfLimit)
    const lowOverallConf =
      defectiveWithConf.length >= 3 &&
      Number(overallDefConfAvg) < safeConfLimit

    // عد كل نوع عيب وترتيبها من الأكثر للأقل تكرارًا
    const defectCounts = {}
    defective.forEach(r => {
      const type = r.defect_type || 'Unknown'
      defectCounts[type] = (defectCounts[type] || 0) + 1
    })

    const breakdown = Object.entries(defectCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([type, count]) => ({
        type,
        count,
        percent: defective.length ? Math.round((count / defective.length) * 100) : 0
      }))

    // تقسيم نسب الثقة إلى 4 شرائح للرسم البياني العمودي
    const buckets = [
      { label: '<40%', min: 0, max: 40, count: 0, color: '#f38ba8' },
      { label: '40-60%', min: 40, max: 60, count: 0, color: '#fab387' },
      { label: '60-80%', min: 60, max: 80, count: 0, color: '#f9e2af' },
      { label: '80-100%', min: 80, max: 101, count: 0, color: '#3ecf8e' }
    ]
    defective.forEach(r => {
      const c = Number(r.confidence) || 0
      const b = buckets.find(x => c >= x.min && c < x.max)
      if (b) b.count += 1
    })
    const maxBucket = Math.max(...buckets.map(b => b.count), 1)

    // تجميع الفحوصات يوم بيوم لآخر 10 أيام مسجلة
    const dailyMap = {}
    batchRows.forEach(r => {
      if (!r.created_at) return
      const d = new Date(r.created_at)
      if (Number.isNaN(d.getTime())) return
      const key = d.toISOString().slice(0, 10)
      const label = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
      if (!dailyMap[key]) dailyMap[key] = { key, label, good: 0, defective: 0, other: 0, total: 0 }
      const st = (r.status || '').toLowerCase()
      if (st === 'good') dailyMap[key].good += 1
      else if (st === 'defective') dailyMap[key].defective += 1
      else dailyMap[key].other += 1
      dailyMap[key].total += 1
    })
    const daily = Object.values(dailyMap).sort((a, b) => a.key.localeCompare(b.key)).slice(-10)
    const maxDaily = Math.max(...daily.map(d => d.total), 1)
    const peakDay = daily.reduce((best, d) => (d.total > (best?.total || 0) ? d : best), null)

    return {
      total,
      defectiveCount: defective.length,
      goodCount: good.length,
      unknownCount,
      passRate,
      defectRate,
      avgConf,
      recentAvgConf,
      overallDefConfAvg,
      lowConfStreak,
      lowOverallConf,
      breakdown,
      buckets,
      maxBucket,
      daily,
      maxDaily,
      peakDay
    }
  }, [batchRows, safeConfLimit])

  // تطبيق الفلاتر والبحث والترتيب على صفوف البلاط المعروضة
  const filteredRows = useMemo(() => {
    const list = batchRows.filter(r => {
      const st = (r.status || '').toLowerCase()
      if (filterStatus === 'Unclassified') {
        if (st === 'good' || st === 'defective') return false
      } else if (filterStatus !== 'All' && st !== filterStatus.toLowerCase()) {
        return false
      }
      if (filterDefect !== 'All' && r.defect_type !== filterDefect) return false
      if (minConf > 0 && (Number(r.confidence) || 0) < minConf) return false
      if (search.trim()) {
        const q = search.toLowerCase()
        const matchId = String(r.id).includes(q)
        const matchType = (r.defect_type || '').toLowerCase().includes(q)
        const matchStatus = (r.status || '').toLowerCase().includes(q)
        const matchBatch = getBatchNameById(getTileBatchId(r)).toLowerCase().includes(q)
        if (!matchId && !matchType && !matchStatus && !matchBatch) return false
      }
      return true
    })

    return [...list].sort((a, b) => {
      if (sortBy === 'oldest') return (Number(a.id) || 0) - (Number(b.id) || 0)
      if (sortBy === 'conf-high') return (Number(b.confidence) || 0) - (Number(a.confidence) || 0)
      if (sortBy === 'conf-low') return (Number(a.confidence) || 0) - (Number(b.confidence) || 0)
      return (Number(b.id) || 0) - (Number(a.id) || 0)
    })
  }, [batchRows, filterStatus, filterDefect, minConf, search, sortBy, getTileBatchId, getBatchNameById])

  // دعم التنقل بالكيبورد (الأسهم وزر Esc) أثناء فتح نافذة تفاصيل البلاطة
  useEffect(() => {
    if (!selectedTile) return
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        setSelectedTile(null)
        setZoomed(false)
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        if (!filteredRows.length) return
        const idx = filteredRows.findIndex(r => r.id === selectedTile.id)
        if (idx === -1) return
        const nextIdx = e.key === 'ArrowRight'
          ? (idx + 1) % filteredRows.length
          : (idx - 1 + filteredRows.length) % filteredRows.length
        setSelectedTile(filteredRows[nextIdx])
        setZoomed(false)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [selectedTile, filteredRows])

  // تشغيل أو إنهاء وضع ملء الشاشة
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.()
      setIsFullscreen(true)
    } else {
      document.exitFullscreen?.()
      setIsFullscreen(false)
    }
  }

  // حفظ رابط البث المباشر للكاميرا محليًا
  const saveCameraUrl = (val) => {
    setCameraUrl(val)
    try { localStorage.setItem(STORAGE_KEYS.camUrl, val) } catch { /* ignore */ }
  }

  // التأكد إن رابط الصورة صالح وبيبدأ بـ http ومش مكتوب فيه EMPTY
  const hasValidImage = (url) => url && url !== 'EMPTY' && url.startsWith('http')

  // تنسيق التاريخ والوقت بشكل مقروء
  const formatDate = (iso) => {
    if (!iso) return '--'
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return '--'
    return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
  }

  // تصدير السجلات المعروضة حاليًا كملف CSV قابل للفتح على Excel
  const exportCSV = () => {
    const headers = ['id', 'created_at', 'batch', 'status', 'defect_type', 'confidence', 'image_url']
    const csvRows = [
      headers.join(','),
      ...filteredRows.map(r => headers.map(h => {
        const val = h === 'batch' ? (getBatchNameById(getTileBatchId(r)) || 'Unassigned') : (r[h] ?? '')
        return `"${String(val).replace(/"/g, '""')}"`
      }).join(','))
    ]
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    const suffix = selectedBatchObj ? selectedBatchObj.name.replace(/\s+/g, '-') : 'all'
    a.download = `opti-tile-${suffix}-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    showToast('CSV Report Downloaded!', 'success')
  }

  // تحريك نقطة التكبير (Zoom Origin) مع حركة الماوس فوق الصورة
  const handleImageMouseMove = (e) => {
    if (!zoomed) return
    const rect = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * 100
    const y = ((e.clientY - rect.top) / rect.height) * 100
    setZoomOrigin(`${x}% ${y}%`)
  }

  // التنقل بين البلاطة السابقة والتالية داخل نافذة المعاينة
  const navigateModal = (dir) => {
    if (!filteredRows.length || !selectedTile) return
    const idx = filteredRows.findIndex(r => r.id === selectedTile.id)
    if (idx === -1) return
    const nextIdx = (idx + dir + filteredRows.length) % filteredRows.length
    setSelectedTile(filteredRows[nextIdx])
    setZoomed(false)
  }

  // حسابات رسم الحلقة الدائرية (Donut Chart) وتحديد شروط التنبيهات
  const radius = 50
  const circumference = 2 * Math.PI * radius
  const goodStroke = (Number(stats.passRate) / 100) * circumference
  const isHighDefectAlert = stats.total > 0 && Number(stats.defectRate) >= safeAlertLimit
  const showConfidenceWarning = stats.lowConfStreak || stats.lowOverallConf
  const statusTabs = stats.unknownCount > 0 ? ['All', 'Defective', 'Good', 'Unclassified'] : ['All', 'Defective', 'Good']

  // إرجاع اللون المناسب حسب حالة البلاطة
  const getStatusColor = (st) => {
    const low = (st || '').toLowerCase()
    if (low === 'good') return '#3ecf8e'
    if (low === 'defective') return '#f38ba8'
    return '#f9e2af'
  }

  return (
    <div style={{ minHeight: '100vh', width: '100%', background: '#0f0f11', color: '#ededed', fontFamily: 'Inter, system-ui, sans-serif' }}>
      {/* التنسيقات العامة وحركات الأنيميشن وتوافق شاشات الموبايل والطباعة */}
      <style>{`
        /* تصفير الهوامش ومنع التمرير الأفقي للصفحة كلها */
        html, body, #root {
          width: 100%;
          max-width: 100%;
          margin: 0;
          padding: 0;
          overflow-x: hidden;
          background: #0f0f11;
        }
        *, *::before, *::after { box-sizing: border-box; }

        /* تأثيرات الحركة عند تمرير الماوس فوق الكروت والأزرار والأعمدة */
        .tile-card { transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease; cursor: pointer; }
        .tile-card:hover { transform: translateY(-3px); border-color: #3ecf8e !important; box-shadow: 0 12px 28px rgba(0,0,0,0.5); }
        .pill-btn { transition: all 0.15s ease; cursor: pointer; }
        .pill-btn:hover { filter: brightness(1.16); }
        .bar-col { transition: opacity 0.2s ease; }
        .bar-col:hover { opacity: 0.8; }

        /* حركة نبض نقطة الاتصال المباشر وحركة ظهور الإشعار المنبثق */
        @keyframes pulseDot { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.4; transform: scale(0.85); } }
        .live-dot { animation: pulseDot 1.6s infinite; }
        @keyframes slideUp { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
        .toast-anim { animation: slideUp 0.25s ease forwards; }

        /* تنسيق الشريط العلوي */
        .opti-header {
          min-height: 56px;
          height: auto;
          background: rgba(20, 20, 23, 0.95);
          backdrop-filter: blur(10px);
          border-bottom: 1px solid #26262a;
          padding: 10px 20px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          position: sticky;
          top: 0;
          z-index: 30;
          gap: 10px;
          flex-wrap: wrap;
        }
        .opti-brand {
          display: flex;
          align-items: center;
          gap: 9px;
          min-width: 0;
          flex-wrap: wrap;
        }
        .opti-actions {
          display: flex;
          gap: 7px;
          align-items: center;
          flex-wrap: wrap;
        }

        /* حاوية المحتوى الرئيسية وشبكات الكروت والرسومات */
        .opti-main {
          max-width: 1360px;
          margin: 0 auto;
          padding: 18px 20px 32px;
        }
        .opti-kpi-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
          gap: 14px;
          margin-bottom: 18px;
        }
        .opti-chart-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
          gap: 14px;
          margin-bottom: 20px;
        }
        .opti-cards-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(245px, 1fr));
          gap: 14px;
        }

        /* شريط الفلاتر وبطاقة الحلقة الدائرية ونافذة التفاصيل */
        .opti-toolbar {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 18px;
          background: #18181b;
          padding: 12px 14px;
          border-radius: 10px;
          border: 1px solid #27272a;
        }
        .opti-toolbar-group {
          display: flex;
          gap: 8px;
          align-items: center;
          flex-wrap: wrap;
        }
        .opti-donut-card {
          background: #18181b;
          border: 1px solid #27272a;
          border-radius: 10px;
          padding: 16px;
          display: flex;
          align-items: center;
          justify-content: space-around;
          gap: 16px;
        }
        .opti-modal-grid {
          padding: 16px 18px;
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
          font-size: 13px;
          border-bottom: 1px solid #27272a;
        }
        .opti-modal-actions {
          padding: 12px 18px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
          background: #141417;
        }
        .opti-toast {
          position: fixed;
          bottom: 20px;
          right: 20px;
          z-index: 60;
          max-width: min(420px, calc(100vw - 28px));
        }
        .opti-daily-scroll {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }

        /* تعديلات الشاشات الصغيرة والموبايل */
        @media (max-width: 768px) {
          .opti-header {
            padding: 10px 14px;
            flex-direction: column;
            align-items: stretch;
            gap: 8px;
          }
          .opti-brand {
            justify-content: space-between;
            width: 100%;
          }
          .opti-brand-sub {
            display: none;
          }
          .opti-actions {
            width: 100%;
            flex-wrap: nowrap;
            overflow-x: auto;
            -webkit-overflow-scrolling: touch;
            padding-bottom: 2px;
            scrollbar-width: none;
          }
          .opti-actions::-webkit-scrollbar { display: none; }
          .opti-actions button {
            white-space: nowrap;
            flex-shrink: 0;
            padding: 6px 10px !important;
            font-size: 11px !important;
          }
          .opti-main {
            padding: 12px 12px 28px;
          }
          .opti-kpi-grid {
            grid-template-columns: 1fr 1fr;
            gap: 10px;
          }
          .opti-kpi-wide {
            grid-column: 1 / -1;
          }
          .opti-chart-grid {
            grid-template-columns: 1fr;
            gap: 12px;
          }
          .opti-cards-grid {
            grid-template-columns: 1fr;
            gap: 12px;
          }
          .opti-toolbar {
            padding: 10px 12px;
          }
          .opti-toolbar-group {
            width: 100%;
          }
          .opti-search-input {
            width: 100% !important;
            flex: 1 1 100%;
          }
          .opti-modal-grid {
            grid-template-columns: 1fr;
            gap: 8px;
            padding: 12px 14px;
          }
          .opti-modal-actions {
            flex-direction: column;
            align-items: stretch;
          }
          .opti-modal-actions button {
            width: 100%;
          }
          .opti-toast {
            left: 14px;
            right: 14px;
            bottom: 14px;
            max-width: none;
          }
          .opti-daily-inner {
            min-width: 320px;
          }
        }

        /* إخفاء الأزرار وتعديل الألوان عند التصدير كـ PDF / الطباعة */
        @media print {
          header button, .no-print { display: none !important; }
          body { background: #fff !important; color: #000 !important; }
        }
      `}</style>

      {/* الشريط العلوي للتحكم: اسم المشروع، حالة الاتصال المباشر، وأزرار الأدوات */}
      <header className="opti-header">
        <div className="opti-brand">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ display: 'inline-block', width: '9px', height: '9px', borderRadius: '2px', background: '#3ecf8e', flexShrink: 0 }} />
            <span style={{ fontWeight: 700, fontSize: '16px', letterSpacing: '0.3px', whiteSpace: 'nowrap' }}>Opti-Tile</span>
            <span className="opti-brand-sub" style={{ color: '#444' }}>/</span>
            <span className="opti-brand-sub" style={{ color: '#888', fontSize: '13px', whiteSpace: 'nowrap' }}>Batch Control Center</span>
          </div>
          {/* شارة حالة الاتصال بقاعدة البيانات (Live أو Offline) */}
          <span
            title={syncError || status}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '11px',
              padding: '3px 10px',
              borderRadius: '99px',
              whiteSpace: 'nowrap',
              background: status === 'Live' ? '#142b21' : status === 'Offline (No Cache)' ? '#2e1b20' : '#2b2518',
              color: status === 'Live' ? '#3ecf8e' : status === 'Offline (No Cache)' ? '#f38ba8' : '#f9e2af',
              border: `1px solid ${status === 'Live' ? '#244f3c' : status === 'Offline (No Cache)' ? '#592b36' : '#524424'}`
            }}
          >
            <span
              className="live-dot"
              style={{
                width: '7px',
                height: '7px',
                borderRadius: '50%',
                background: status === 'Live' ? '#3ecf8e' : status === 'Offline (No Cache)' ? '#f38ba8' : '#f9e2af'
              }}
            />
            {status}
          </span>
        </div>

        {/* أزرار الأدوات السريعة: تجربة، كاميرا، صوت، PDF، CSV، ملء الشاشة، تحديث */}
        <div className="opti-actions no-print">
          <button onClick={triggerDemoTile} title="Simulate a live inspection" className="pill-btn" style={{ background: '#262038', color: '#cba6f7', border: '1px solid #45356b', borderRadius: '6px', padding: '6px 11px', fontSize: '12px', fontWeight: 500 }}>
            Demo
          </button>
          <button onClick={() => setShowCamera(!showCamera)} className="pill-btn" style={{ background: showCamera ? '#1b2e26' : '#202024', color: showCamera ? '#3ecf8e' : '#ededed', border: '1px solid #303036', borderRadius: '6px', padding: '6px 11px', fontSize: '12px' }}>
            Live Cam
          </button>
          <button onClick={() => setSoundEnabled(!soundEnabled)} className="pill-btn" style={{ background: soundEnabled ? '#1b2e26' : '#202024', color: soundEnabled ? '#3ecf8e' : '#888', border: '1px solid #303036', borderRadius: '6px', padding: '6px 10px', fontSize: '12px' }}>
            {soundEnabled ? 'Sound On' : 'Sound Off'}
          </button>
          <button onClick={() => window.print()} className="pill-btn" style={{ background: '#202024', color: '#ededed', border: '1px solid #303036', borderRadius: '6px', padding: '6px 11px', fontSize: '12px' }}>
            PDF
          </button>
          <button onClick={exportCSV} className="pill-btn" style={{ background: '#1b2e26', color: '#3ecf8e', border: '1px solid #254d3c', borderRadius: '6px', padding: '6px 11px', fontSize: '12px', fontWeight: 500 }}>
            CSV
          </button>
          <button onClick={toggleFullscreen} title="Fullscreen" className="pill-btn" style={{ background: '#202024', color: '#ededed', border: '1px solid #303036', borderRadius: '6px', padding: '6px 10px', fontSize: '12px' }}>
            {isFullscreen ? 'Exit Full' : 'Full'}
          </button>
          <button onClick={fetchData} title="Refresh" className="pill-btn" style={{ background: '#202024', color: '#ededed', border: '1px solid #303036', borderRadius: '6px', padding: '6px 10px', fontSize: '12px' }}>
            Refresh
          </button>
        </div>
      </header>

      <main className="opti-main">

        {/* شريط تحذير فشل الاتصال بـ Supabase (بيظهر فقط لو حصل خطأ في المزامنة) */}
        {syncError && status !== 'Live' && (
          <div className="no-print" style={{ background: 'rgba(249, 226, 175, 0.08)', border: '1px solid #524424', borderRadius: '10px', padding: '10px 14px', marginBottom: '14px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', fontSize: '12px', color: '#f9e2af' }}>
            <span>
              <b>Sync Warning:</b> {syncError}
              {status === 'Offline (Cached)' ? ' - showing locally cached records.' : ' - check Wi-Fi or verify Supabase project is not paused.'}
            </span>
            <button onClick={fetchData} className="pill-btn" style={{ background: '#2b2518', color: '#f9e2af', border: '1px solid #6b5a2f', borderRadius: '6px', padding: '4px 10px', fontSize: '11px', fontWeight: 600 }}>
              Retry Sync
            </button>
          </div>
        )}

        {/* شريط إدارة الدفعات (Batch Mode): اختيار دفعة أو إنشاء دفعة جديدة أو إيقاف التسجيل */}
        <div className="no-print" style={{ background: '#18181b', border: '1px solid #27272a', borderRadius: '10px', padding: '11px 14px', marginBottom: '14px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', flex: '1 1 auto', minWidth: 0 }}>
            <span style={{ fontSize: '11px', color: '#888', letterSpacing: '0.6px', fontWeight: 600 }}>BATCH MODE:</span>
            <select
              value={selectedBatchFilter}
              onChange={(e) => setSelectedBatchFilter(e.target.value)}
              style={{ background: '#121215', border: '1px solid #303036', color: '#ededed', borderRadius: '6px', padding: '5px 10px', fontSize: '12px', outline: 'none', maxWidth: '100%' }}
            >
              <option value="All">All Inspections ({rows.length})</option>
              {batches.map(b => (
                <option key={b.id} value={b.id}>
                  {b.name} ({batchCounts[b.id] || 0} tiles){b.id === activeBatchId ? ' - Recording' : ''}
                </option>
              ))}
            </select>

            {/* شارة تقييم الدفعة المختارة (ناجحة أو تحتاج مراجعة) */}
            {selectedBatchObj && stats.total > 0 && (
              <span
                style={{
                  fontSize: '10px',
                  fontWeight: 700,
                  padding: '3px 9px',
                  borderRadius: '99px',
                  letterSpacing: '0.5px',
                  background: isHighDefectAlert ? 'rgba(243,139,168,0.16)' : 'rgba(62,207,142,0.16)',
                  color: isHighDefectAlert ? '#f38ba8' : '#3ecf8e',
                  border: `1px solid ${isHighDefectAlert ? '#f38ba855' : '#3ecf8e55'}`
                }}
              >
                {isHighDefectAlert ? 'BATCH NEEDS REVIEW' : 'BATCH PASSED'}
              </span>
            )}

            {selectedBatchObj && (
              <button
                onClick={() => handleDeleteBatch(selectedBatchObj.id)}
                title="Delete batch label only"
                className="pill-btn"
                style={{ background: '#262023', color: '#f38ba8', border: '1px solid #4a2a33', borderRadius: '6px', padding: '4px 8px', fontSize: '11px' }}
              >
                Remove Label
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
            {activeBatchObj ? (
              <>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#3ecf8e', background: '#142b21', border: '1px solid #244f3c', padding: '4px 10px', borderRadius: '99px' }}>
                  <span className="live-dot" style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#3ecf8e' }} />
                  Recording: {activeBatchObj.name}
                </span>
                <button onClick={handleEndBatch} className="pill-btn" style={{ background: '#2e1b20', color: '#f38ba8', border: '1px solid #592b36', borderRadius: '6px', padding: '5px 10px', fontSize: '11px', fontWeight: 600 }}>
                  End Batch
                </button>
              </>
            ) : showNewBatchForm ? (
              <form onSubmit={handleStartBatch} style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                <input
                  type="text"
                  placeholder="e.g. Box A / Lot 1"
                  value={newBatchName}
                  onChange={(e) => setNewBatchName(e.target.value)}
                  autoFocus
                  style={{ background: '#121215', border: '1px solid #3ecf8e', color: '#ededed', borderRadius: '6px', padding: '5px 10px', fontSize: '12px', outline: 'none', width: '150px' }}
                />
                <button type="submit" className="pill-btn" style={{ background: '#3ecf8e', color: '#0f0f11', border: 'none', borderRadius: '6px', padding: '5px 10px', fontSize: '11px', fontWeight: 700 }}>
                  Start
                </button>
                <button type="button" onClick={() => { setShowNewBatchForm(false); setNewBatchName('') }} className="pill-btn" style={{ background: '#232328', color: '#aaa', border: '1px solid #333', borderRadius: '6px', padding: '5px 9px', fontSize: '11px' }}>
                  Cancel
                </button>
              </form>
            ) : (
              <button onClick={() => setShowNewBatchForm(true)} className="pill-btn" style={{ background: '#1b2e26', color: '#3ecf8e', border: '1px solid #254d3c', borderRadius: '6px', padding: '5px 11px', fontSize: '12px', fontWeight: 600 }}>
                + New Batch
              </button>
            )}
          </div>
        </div>

        {/* الشريط الأحمر لتنبيه ارتفاع نسبة العيوب عن الحد المسموح (20% افتراضيًا) */}
        {isHighDefectAlert && (
          <div style={{ background: 'rgba(243, 139, 168, 0.12)', border: '1px solid #f38ba866', borderRadius: '10px', padding: '11px 16px', marginBottom: '12px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', fontSize: '13px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '1 1 260px' }}>
              <span>
                <b style={{ color: '#f38ba8' }}>BATCH QUALITY ALERT:</b> Defect rate is currently <b>{stats.defectRate}%</b> (threshold: {safeAlertLimit}%). High defect rate in {selectedBatchObj ? `"${selectedBatchObj.name}"` : 'current batch'} - inspect tile quality or camera lighting.
              </span>
            </div>
            {/* مربع تعديل حد الإنذار المئوي */}
            <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#ccc' }}>
              <span>Alert Limit:</span>
              <input
                type="number" min="1" max="100" value={alertThreshold}
                onChange={(e) => setAlertThreshold(e.target.value)}
                style={{ width: '54px', background: '#141417', border: '1px solid #444', color: '#ededed', borderRadius: '5px', padding: '3px 6px', fontSize: '11px' }}
              />
              <span>%</span>
            </div>
          </div>
        )}

        {/* الشريط الأصفر لتحذير ضعف الإضاءة أو وضوح الكاميرا عند انخفاض نسبة الثقة */}
        {showConfidenceWarning && (
          <div style={{ background: 'rgba(249, 226, 175, 0.1)', border: '1px solid #f9e2af66', borderRadius: '10px', padding: '11px 16px', marginBottom: '14px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', fontSize: '13px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '1 1 260px' }}>
              <span>
                <b style={{ color: '#f9e2af' }}>LIGHTING / OPTICS CHECK:</b>{' '}
                {stats.lowConfStreak
                  ? <>Last 3 defective detections averaged <b>{stats.recentAvgConf}%</b> confidence (below {safeConfLimit}%). Inspect lighting, lens clarity, or camera focus before continuing.</>
                  : <>Mean defect confidence is <b>{stats.overallDefConfAvg}%</b> (below {safeConfLimit}%). Inspect lighting, lens clarity, or camera focus.</>}
              </span>
            </div>
            <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#ccc' }}>
              <span>Min Health:</span>
              <input
                type="number" min="10" max="95" value={confWarnThreshold}
                onChange={(e) => setConfWarnThreshold(e.target.value)}
                style={{ width: '54px', background: '#141417', border: '1px solid #524424', color: '#ededed', borderRadius: '5px', padding: '3px 6px', fontSize: '11px' }}
              />
              <span>%</span>
            </div>
          </div>
        )}

        {/* قسم عرض بث الكاميرا المباشر (بيظهر عند الضغط على زر Live Cam) */}
        {showCamera && (
          <div className="no-print" style={{ background: '#18181b', border: '1px solid #2d4a3e', borderRadius: '10px', padding: '14px', marginBottom: '16px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 600 }}>
                <span className="live-dot" style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#f38ba8' }} />
                <span>Live Inspection Camera Feed</span>
              </div>
              <input
                type="text"
                placeholder="Paste stream URL (e.g. http://192.168.1.5:8080/video)"
                value={cameraUrl}
                onChange={(e) => saveCameraUrl(e.target.value)}
                style={{ flex: '1 1 220px', width: '100%', maxWidth: '420px', background: '#111114', border: '1px solid #303036', color: '#ededed', borderRadius: '6px', padding: '6px 12px', fontSize: '12px', outline: 'none' }}
              />
            </div>
            <div style={{ height: '240px', background: '#0c0c0e', borderRadius: '8px', border: '1px solid #26262a', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', padding: '8px', textAlign: 'center' }}>
              {cameraUrl ? (
                <img src={cameraUrl} alt="Live Camera Stream" style={{ maxHeight: '100%', maxWidth: '100%', objectFit: 'contain' }} />
              ) : (
                <span style={{ color: '#666', fontSize: '13px' }}>Paste your Raspberry Pi or IP Webcam stream URL above to monitor live video here.</span>
              )}
            </div>
          </div>
        )}

        {/* شريط الملخص التلقائي (أكثر عيب تكرارًا، يوم الذروة، متوسط الثقة) وزر مسح الفلاتر */}
        {stats.total > 0 && (
          <div style={{ background: 'linear-gradient(90deg, rgba(62,207,142,0.1) 0%, rgba(137,180,250,0.08) 100%)', border: '1px solid #263b33', borderRadius: '10px', padding: '11px 16px', marginBottom: '18px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', fontSize: '12.5px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ background: '#3ecf8e', color: '#0f0f11', fontWeight: 700, fontSize: '10px', padding: '3px 8px', borderRadius: '99px', letterSpacing: '0.6px' }}>AUTO INSIGHTS</span>
              <span>Top Defect: <b style={{ color: '#f38ba8' }}>{stats.breakdown[0]?.type || 'None'}</b> ({stats.breakdown[0]?.percent || 0}%)</span>
              <span style={{ color: '#444' }}>|</span>
              <span>Peak Day: <b style={{ color: '#89b4fa' }}>{stats.peakDay?.label || '--'}</b> ({stats.peakDay?.total || 0} tiles)</span>
              <span style={{ color: '#444' }}>|</span>
              <span>Mean Confidence: <b style={{ color: '#f9e2af' }}>{stats.avgConf}%</b></span>
            </div>
            {(filterStatus !== 'All' || filterDefect !== 'All' || minConf > 0 || search || selectedBatchFilter !== 'All') && (
              <button
                onClick={() => { setFilterStatus('All'); setFilterDefect('All'); setMinConf(0); setSearch(''); setSelectedBatchFilter('All') }}
                style={{ background: '#26262a', color: '#3ecf8e', border: '1px solid #3ecf8e55', borderRadius: '6px', padding: '4px 10px', fontSize: '11px', cursor: 'pointer' }}
              >
                Clear Filters
              </button>
            )}
          </div>
        )}

        {/* الكروت الأربعة العلوية: الإجمالي، المعيب، السليم، وتوزيع أعلى 4 أنواع عيوب */}
        <div className="opti-kpi-grid">
          {/* كارت إجمالي البلاط المفحوص */}
          <div className="opti-kpi-wide" style={{ background: '#18181b', border: '1px solid #27272a', borderRadius: '10px', padding: '16px 18px' }}>
            <div style={{ fontSize: '11px', color: '#888', letterSpacing: '0.8px' }}>
              {selectedBatchObj ? `TOTAL IN ${selectedBatchObj.name.toUpperCase()}` : 'TOTAL INSPECTED'}
            </div>
            <div style={{ fontSize: '30px', fontWeight: 700, marginTop: '6px' }}>{stats.total}</div>
            <div style={{ fontSize: '12px', color: '#666', marginTop: '4px' }}>
              Records synced from YOLOv8s
              {stats.unknownCount > 0 && (
                <span style={{ color: '#f9e2af', marginLeft: '6px' }}>- {stats.unknownCount} unclassified</span>
              )}
            </div>
          </div>

          {/* كارت عدد ونسبة البلاط المعيب */}
          <div style={{ background: '#18181b', border: '1px solid #27272a', borderRadius: '10px', padding: '16px 18px' }}>
            <div style={{ fontSize: '11px', color: '#888', letterSpacing: '0.8px' }}>DEFECTIVE TILES</div>
            <div style={{ fontSize: '30px', fontWeight: 700, marginTop: '6px', color: '#f38ba8' }}>{stats.defectiveCount}</div>
            <div style={{ fontSize: '12px', color: '#888', marginTop: '4px' }}>Defect Rate: <b style={{ color: '#f38ba8' }}>{stats.defectRate}%</b></div>
          </div>

          {/* كارت عدد ونسبة البلاط السليم */}
          <div style={{ background: '#18181b', border: '1px solid #27272a', borderRadius: '10px', padding: '16px 18px' }}>
            <div style={{ fontSize: '11px', color: '#888', letterSpacing: '0.8px' }}>GOOD TILES</div>
            <div style={{ fontSize: '30px', fontWeight: 700, marginTop: '6px', color: '#3ecf8e' }}>{stats.goodCount}</div>
            <div style={{ fontSize: '12px', color: '#888', marginTop: '4px' }}>Pass Rate: <b style={{ color: '#3ecf8e' }}>{stats.passRate}%</b></div>
          </div>

          {/* كارت أعلى 4 أنواع عيوب مع إمكانية الضغط للفلترة */}
          <div className="opti-kpi-wide" style={{ background: '#141417', backgroundImage: 'radial-gradient(#26262a 1px, transparent 1px)', backgroundSize: '16px 16px', border: '1px solid #27272a', borderRadius: '10px', padding: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <span style={{ fontSize: '11px', color: '#888', letterSpacing: '0.8px' }}>DEFECT TYPES (CLICK TO FILTER)</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
              {stats.breakdown.length === 0 ? (
                <span style={{ fontSize: '12px', color: '#666' }}>No defective tiles in current view.</span>
              ) : stats.breakdown.slice(0, 4).map(item => {
                const active = filterDefect === item.type
                return (
                  <div
                    key={item.type}
                    onClick={() => setFilterDefect(active ? 'All' : item.type)}
                    style={{ cursor: 'pointer', padding: '3px 6px', borderRadius: '6px', background: active ? '#1e352b' : 'transparent' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginBottom: '3px', gap: '8px' }}>
                      <span style={{ color: active ? '#3ecf8e' : '#ccc', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.type}</span>
                      <span style={{ color: '#888', whiteSpace: 'nowrap' }}>{item.count} ({item.percent}%)</span>
                    </div>
                    <div style={{ height: '5px', background: '#26262a', borderRadius: '99px', overflow: 'hidden' }}>
                      <div style={{ width: `${item.percent}%`, height: '100%', background: active ? '#3ecf8e' : '#89b4fa', borderRadius: '99px', transition: 'width 0.4s ease' }} />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* شبكة الرسومات البيانية الثلاثة: الحلقة الدائرية، أعمدة الثقة، الفحوصات اليومية */}
        <div className="opti-chart-grid">
          {/* رسم الحلقة الدائرية لنسبة الجودة (سليم مقابل معيب) */}
          <div className="opti-donut-card">
            <div style={{ position: 'relative', width: '124px', height: '124px', flexShrink: 0 }}>
              <svg width="124" height="124" viewBox="0 0 124 124" style={{ transform: 'rotate(-90deg)' }}>
                <circle cx="62" cy="62" r={radius} fill="none" stroke="#f38ba8" strokeWidth="13" strokeOpacity="0.85" />
                <circle
                  cx="62" cy="62" r={radius} fill="none" stroke="#3ecf8e" strokeWidth="13"
                  strokeDasharray={`${goodStroke} ${circumference}`}
                  strokeLinecap="round"
                  style={{ transition: 'stroke-dasharray 0.6s ease' }}
                />
              </svg>
              <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ fontSize: '19px', fontWeight: 700, color: '#3ecf8e' }}>{stats.passRate}%</span>
                <span style={{ fontSize: '9px', color: '#888', letterSpacing: '0.5px' }}>PASS RATE</span>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12px' }}>
              <div style={{ fontSize: '11px', color: '#888', letterSpacing: '0.8px' }}>QUALITY RATIO</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#3ecf8e' }} />
                <span>Good: <b>{stats.goodCount}</b></span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#f38ba8' }} />
                <span>Defective: <b>{stats.defectiveCount}</b></span>
              </div>
              {stats.unknownCount > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#f9e2af' }} />
                  <span>Unclassified: <b>{stats.unknownCount}</b></span>
                </div>
              )}
            </div>
          </div>

          {/* رسم توزيع نسب ثقة الموديل على البلاط المعيب */}
          <div style={{ background: '#18181b', border: '1px solid #27272a', borderRadius: '10px', padding: '16px 18px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '11px', color: '#888', letterSpacing: '0.8px' }}>MODEL CONFIDENCE DISTRIBUTION</span>
              <span style={{ fontSize: '11px', color: '#f9e2af', whiteSpace: 'nowrap' }}>Avg {stats.avgConf}%</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: '12px', height: '110px', paddingTop: '8px' }}>
              {stats.buckets.map(b => {
                const h = Math.round((b.count / stats.maxBucket) * 82)
                return (
                  <div key={b.label} className="bar-col" style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px' }}>
                    <span style={{ fontSize: '10px', color: '#aaa', fontWeight: 600 }}>{b.count}</span>
                    <div style={{ width: '100%', maxWidth: '42px', height: `${Math.max(h, 5)}px`, background: b.color, borderRadius: '5px 5px 2px 2px', transition: 'height 0.4s ease' }} />
                    <span style={{ fontSize: '10px', color: '#888' }}>{b.label}</span>
                  </div>
                )
              })}
            </div>
          </div>

          {/* رسم عدد الفحوصات اليومية المكدس (معيب + سليم) */}
          <div style={{ background: '#18181b', border: '1px solid #27272a', borderRadius: '10px', padding: '16px 18px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '8px' }}>
              <span style={{ fontSize: '11px', color: '#888', letterSpacing: '0.8px' }}>DAILY INSPECTIONS</span>
              <div style={{ display: 'flex', gap: '10px', fontSize: '10px', color: '#aaa', whiteSpace: 'nowrap' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '2px', background: '#f38ba8', display: 'inline-block' }} />
                  Def
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '2px', background: '#3ecf8e', display: 'inline-block' }} />
                  Good
                </span>
              </div>
            </div>
            <div className="opti-daily-scroll">
              <div className="opti-daily-inner" style={{ display: 'flex', alignItems: 'flex-end', gap: '8px', height: '110px', paddingTop: '8px' }}>
                {stats.daily.length === 0 ? (
                  <div style={{ width: '100%', textAlign: 'center', color: '#666', fontSize: '12px', alignSelf: 'center' }}>No dated records yet.</div>
                ) : stats.daily.map(day => {
                  const defH = Math.round((day.defective / stats.maxDaily) * 82)
                  const goodH = Math.round((day.good / stats.maxDaily) * 82)
                  const otherH = Math.round((day.other / stats.maxDaily) * 82)
                  return (
                    <div key={day.key} className="bar-col" title={`${day.label}: ${day.defective} Defective, ${day.good} Good${day.other ? `, ${day.other} Other` : ''}`} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px' }}>
                      <span style={{ fontSize: '10px', color: '#888' }}>{day.total}</span>
                      <div style={{ width: '100%', maxWidth: '28px', display: 'flex', flexDirection: 'column-reverse', borderRadius: '4px', overflow: 'hidden', background: '#26262a' }}>
                        {day.defective > 0 && <div style={{ height: `${Math.max(defH, 4)}px`, background: '#f38ba8' }} />}
                        {day.good > 0 && <div style={{ height: `${Math.max(goodH, 4)}px`, background: '#3ecf8e' }} />}
                        {day.other > 0 && <div style={{ height: `${Math.max(otherH, 4)}px`, background: '#f9e2af' }} />}
                      </div>
                      <span style={{ fontSize: '9px', color: '#888', whiteSpace: 'nowrap' }}>{day.label}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        {/* شريط أدوات الفلترة والبحث والترتيب والتبديل بين عرض الكروت والجدول */}
        <div className="opti-toolbar no-print">
          <div className="opti-toolbar-group">
            {statusTabs.map(tab => (
              <button
                key={tab}
                onClick={() => setFilterStatus(tab)}
                className="pill-btn"
                style={{
                  padding: '6px 12px',
                  borderRadius: '6px',
                  fontSize: '12px',
                  fontWeight: 500,
                  border: filterStatus === tab ? '1px solid #3ecf8e' : '1px solid #303036',
                  background: filterStatus === tab ? '#1b2e26' : '#202024',
                  color: filterStatus === tab ? '#3ecf8e' : tab === 'Unclassified' ? '#f9e2af' : '#bbb'
                }}
              >
                {tab}
              </button>
            ))}

            <input
              type="text"
              className="opti-search-input"
              placeholder="Search ID, defect, or batch..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ background: '#121215', border: '1px solid #303036', color: '#ededed', borderRadius: '6px', padding: '6px 12px', fontSize: '12px', outline: 'none', width: '185px' }}
            />

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#121215', border: '1px solid #303036', borderRadius: '6px', padding: '5px 10px', fontSize: '11px', color: '#aaa' }}>
              <span>Min Conf: <b style={{ color: '#3ecf8e' }}>{minConf}%</b></span>
              <input
                type="range" min="0" max="90" step="5" value={minConf}
                onChange={(e) => setMinConf(Number(e.target.value))}
                style={{ width: '75px', accentColor: '#3ecf8e', cursor: 'pointer' }}
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              style={{ background: '#121215', border: '1px solid #303036', color: '#ededed', borderRadius: '6px', padding: '6px 10px', fontSize: '12px', outline: 'none', cursor: 'pointer' }}
            >
              <option value="newest">Sort: Newest</option>
              <option value="oldest">Sort: Oldest</option>
              <option value="conf-high">Confidence: High to Low</option>
              <option value="conf-low">Confidence: Low to High</option>
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '12px', color: '#888' }}>{filteredRows.length} tiles</span>
            <button onClick={() => setViewMode('cards')} className="pill-btn" style={{ padding: '5px 10px', borderRadius: '6px', fontSize: '12px', background: viewMode === 'cards' ? '#3ecf8e' : '#232328', color: viewMode === 'cards' ? '#111' : '#ccc', border: 'none', fontWeight: 600 }}>
              Cards
            </button>
            <button onClick={() => setViewMode('table')} className="pill-btn" style={{ padding: '5px 10px', borderRadius: '6px', fontSize: '12px', background: viewMode === 'table' ? '#3ecf8e' : '#232328', color: viewMode === 'table' ? '#111' : '#ccc', border: 'none', fontWeight: 600 }}>
              Table
            </button>
          </div>
        </div>

        {/* منطقة عرض البلاطات: رسالة فراغ، أو شبكة كروت، أو جدول بيانات */}
        {filteredRows.length === 0 ? (
          <div style={{ background: '#18181b', border: '1px solid #27272a', borderRadius: '10px', padding: '38px 20px', textAlign: 'center', color: '#888', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
            <span>
              {rows.length === 0
                ? 'No inspection records loaded yet. Check your connection or try Demo mode.'
                : 'No tiles match your current batch or filters.'}
            </span>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
              <button onClick={fetchData} className="pill-btn" style={{ background: '#202024', color: '#ededed', border: '1px solid #303036', borderRadius: '6px', padding: '6px 12px', fontSize: '12px' }}>
                Retry Sync
              </button>
              <button onClick={triggerDemoTile} className="pill-btn" style={{ background: '#262038', color: '#cba6f7', border: '1px solid #45356b', borderRadius: '6px', padding: '6px 12px', fontSize: '12px' }}>
                Add Demo Tile
              </button>
            </div>
          </div>
        ) : viewMode === 'cards' ? (
          /* عرض الكروت بالصور والتفاصيل */
          <div className="opti-cards-grid">
            {filteredRows.map(tile => {
              const st = (tile.status || '').toLowerCase()
              const isDefective = st === 'defective'
              const isGood = st === 'good'
              const conf = Number(tile.confidence) || 0
              const bName = getBatchNameById(getTileBatchId(tile))
              return (
                <div
                  key={tile.id}
                  onClick={() => { setSelectedTile(tile); setZoomed(false) }}
                  className="tile-card"
                  style={{ background: '#18181b', border: '1px solid #27272a', borderRadius: '10px', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
                >
                  {/* منطقة الصورة أو النص البديل للبلاط السليم أو الفارغ */}
                  <div style={{ height: '155px', background: '#121215', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                    {hasValidImage(tile.image_url) ? (
                      <TileImage src={tile.image_url} alt={`Tile ${tile.id}`} />
                    ) : (
                      <div style={{ textAlign: 'center', color: isGood ? '#3ecf8e' : isDefective ? '#666' : '#f9e2af' }}>
                        <div style={{ fontSize: '18px', fontWeight: 700, letterSpacing: '1px' }}>{isGood ? 'PASS' : isDefective ? 'NO IMG' : 'N/A'}</div>
                        <div style={{ fontSize: '11px', marginTop: '4px', opacity: 0.8 }}>{isGood ? 'Clean Tile' : isDefective ? 'No Image' : 'Unclassified'}</div>
                      </div>
                    )}
                    <span style={{ position: 'absolute', top: '10px', left: '10px', background: 'rgba(15,15,17,0.85)', padding: '3px 8px', borderRadius: '6px', fontSize: '11px', color: '#ccc', border: '1px solid #333' }}>
                      #{tile.id}{tile._isDemo ? ' (DEMO)' : ''}
                    </span>
                    <span style={{ position: 'absolute', top: '10px', right: '10px', padding: '3px 9px', borderRadius: '99px', fontSize: '11px', fontWeight: 600, background: isGood ? 'rgba(62,207,142,0.18)' : isDefective ? 'rgba(243,139,168,0.18)' : 'rgba(249,226,175,0.18)', color: getStatusColor(tile.status), border: `1px solid ${getStatusColor(tile.status)}55` }}>
                      {tile.status || 'Unknown'}
                    </span>
                    {bName && (
                      <span style={{ position: 'absolute', bottom: '8px', left: '10px', background: 'rgba(15,15,17,0.85)', padding: '2px 7px', borderRadius: '5px', fontSize: '10px', color: '#89b4fa', border: '1px solid #30425d' }}>
                        {bName}
                      </span>
                    )}
                  </div>

                  {/* معلومات نوع العيب والتاريخ وشريط الثقة أسفل الصورة */}
                  <div style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '13px', fontWeight: 600, color: '#ededed', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tile.defect_type || 'None'}</span>
                      <span style={{ fontSize: '11px', color: '#777', whiteSpace: 'nowrap' }}>{formatDate(tile.created_at)}</span>
                    </div>

                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#888', marginBottom: '4px' }}>
                        <span>Confidence</span>
                        <span style={{ color: '#ededed', fontWeight: 600 }}>{conf}%</span>
                      </div>
                      <div style={{ height: '6px', background: '#26262a', borderRadius: '99px', overflow: 'hidden' }}>
                        <div style={{ width: `${Math.min(conf, 100)}%`, height: '100%', background: conf >= 70 ? '#3ecf8e' : conf >= 50 ? '#f9e2af' : '#f38ba8', borderRadius: '99px' }} />
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          /* عرض الجدول التفصيلي لجميع البلاطات */
          <div style={{ background: '#18181b', border: '1px solid #27272a', borderRadius: '10px', overflowX: 'auto' }}>
            <table style={{ width: '100%', minWidth: '600px', borderCollapse: 'collapse', fontSize: '13px', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #2e2e32', color: '#888', fontSize: '11px', textTransform: 'uppercase' }}>
                  <th style={{ padding: '12px 14px' }}>ID</th>
                  <th style={{ padding: '12px 14px' }}>Batch</th>
                  <th style={{ padding: '12px 14px' }}>Status</th>
                  <th style={{ padding: '12px 14px' }}>Defect Type</th>
                  <th style={{ padding: '12px 14px' }}>Confidence</th>
                  <th style={{ padding: '12px 14px' }}>Time</th>
                  <th style={{ padding: '12px 14px' }}>Preview</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map(tile => {
                  const bName = getBatchNameById(getTileBatchId(tile))
                  return (
                    <tr key={tile.id} onClick={() => { setSelectedTile(tile); setZoomed(false) }} style={{ borderBottom: '1px solid #242428', cursor: 'pointer' }}>
                      <td style={{ padding: '10px 14px', fontWeight: 600 }}>#{tile.id}</td>
                      <td style={{ padding: '10px 14px', color: bName ? '#89b4fa' : '#666' }}>{bName || '-'}</td>
                      <td style={{ padding: '10px 14px' }}>
                        <span style={{ color: getStatusColor(tile.status), fontWeight: 600 }}>{tile.status || 'Unknown'}</span>
                      </td>
                      <td style={{ padding: '10px 14px' }}>{tile.defect_type || 'None'}</td>
                      <td style={{ padding: '10px 14px' }}>{tile.confidence}%</td>
                      <td style={{ padding: '10px 14px', color: '#888' }}>{formatDate(tile.created_at)}</td>
                      <td style={{ padding: '10px 14px', color: '#89b4fa' }}>{hasValidImage(tile.image_url) ? 'Inspect' : '-'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {/* نافذة المعاينة والتكبير (Lightbox) مع أزرار التعديل والحذف وتحديد الدفعة */}
      {selectedTile && (
        <div
          onClick={() => { setSelectedTile(null); setZoomed(false) }}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: '14px' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ background: '#18181b', border: '1px solid #333', borderRadius: '14px', maxWidth: '640px', width: '100%', maxHeight: '94vh', overflowY: 'auto', boxShadow: '0 24px 60px rgba(0,0,0,0.7)' }}
          >
            {/* رأس نافذة المعاينة: رقم البلاطة وأزرار التنقل والإغلاق */}
            <div style={{ padding: '12px 16px', borderBottom: '1px solid #27272a', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 700 }}>Tile #{selectedTile.id}</span>
                <span className="opti-brand-sub" style={{ fontSize: '11px', color: '#888' }}>Use Left / Right arrows to navigate</span>
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button onClick={() => navigateModal(-1)} style={{ background: '#26262a', color: '#ddd', border: 'none', borderRadius: '6px', padding: '5px 10px', fontSize: '11px', cursor: 'pointer' }}>Prev</button>
                <button onClick={() => navigateModal(1)} style={{ background: '#26262a', color: '#ddd', border: 'none', borderRadius: '6px', padding: '5px 10px', fontSize: '11px', cursor: 'pointer' }}>Next</button>
                <button onClick={() => { setSelectedTile(null); setZoomed(false) }} style={{ background: '#2e2226', color: '#f38ba8', border: 'none', borderRadius: '6px', padding: '5px 10px', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}>X</button>
              </div>
            </div>

            {/* مساحة عرض الصورة مع خاصية التكبير 2x عند الضغط */}
            {hasValidImage(selectedTile.image_url) && (
              <div
                onClick={() => setZoomed(!zoomed)}
                onMouseMove={handleImageMouseMove}
                style={{ background: '#0c0c0e', height: 'min(360px, 46vh)', display: 'flex', justifyContent: 'center', alignItems: 'center', overflow: 'hidden', position: 'relative', cursor: zoomed ? 'zoom-out' : 'zoom-in' }}
              >
                <img
                  src={selectedTile.image_url}
                  alt="Tile"
                  style={{
                    maxWidth: '100%',
                    maxHeight: '100%',
                    objectFit: 'contain',
                    transform: zoomed ? 'scale(2.1)' : 'scale(1)',
                    transformOrigin: zoomOrigin,
                    transition: zoomed ? 'transform 0.08s ease-out' : 'transform 0.25s ease'
                  }}
                />
                <span style={{ position: 'absolute', bottom: '10px', right: '12px', background: 'rgba(0,0,0,0.72)', color: '#ccc', fontSize: '11px', padding: '4px 9px', borderRadius: '6px', pointerEvents: 'none' }}>
                  {zoomed ? 'Tap/Click to Reset Zoom' : 'Tap/Click to Zoom 2x'}
                </span>
              </div>
            )}

            {/* تفاصيل السجل وإمكانية تغيير الدفعة */}
            <div className="opti-modal-grid">
              <div><span style={{ color: '#888' }}>Status: </span><b style={{ color: getStatusColor(selectedTile.status) }}>{selectedTile.status || 'Unknown'}</b></div>
              <div><span style={{ color: '#888' }}>Defect: </span><b>{selectedTile.defect_type || 'None'}</b></div>
              <div><span style={{ color: '#888' }}>Confidence: </span><b>{selectedTile.confidence}%</b></div>
              <div><span style={{ color: '#888' }}>Timestamp: </span><b>{formatDate(selectedTile.created_at)}</b></div>
              {batches.length > 0 && (
                <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', paddingTop: '4px' }}>
                  <span style={{ color: '#888' }}>Batch:</span>
                  <select
                    value={getTileBatchId(selectedTile)}
                    onChange={(e) => handleAssignTileBatch(selectedTile, e.target.value)}
                    style={{ background: '#121215', border: '1px solid #303036', color: '#ededed', borderRadius: '6px', padding: '4px 10px', fontSize: '12px', outline: 'none' }}
                  >
                    <option value="">Unassigned</option>
                    {batches.map(b => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* شريط أزرار التدخل البشري: تعديل الحالة أو حذف السجل نهائيًا */}
            <div className="opti-modal-actions">
              <button
                disabled={busyAction}
                onClick={() => handleToggleStatus(selectedTile)}
                className="pill-btn"
                style={{ background: '#1b2e26', color: '#3ecf8e', border: '1px solid #254d3c', borderRadius: '6px', padding: '8px 12px', fontSize: '12px', fontWeight: 500 }}
              >
                Mark as {selectedTile.status?.toLowerCase() === 'good' ? 'Defective' : 'Good'}
              </button>
              <button
                disabled={busyAction}
                onClick={() => handleDeleteTile(selectedTile)}
                className="pill-btn"
                style={{ background: '#2e1b20', color: '#f38ba8', border: '1px solid #592b36', borderRadius: '6px', padding: '8px 12px', fontSize: '12px', fontWeight: 500 }}
              >
                Delete Record
              </button>
            </div>
          </div>
        </div>
      )}

      {/* الإشعار المؤقت أسفل الشاشة (Toast Notification) */}
      {toast && (
        <div
          className="toast-anim opti-toast"
          style={{
            background: toast.type === 'danger' ? '#2c181e' : toast.type === 'info' ? '#1c2026' : '#152b22',
            border: `1px solid ${toast.type === 'danger' ? '#f38ba8' : toast.type === 'info' ? '#89b4fa' : '#3ecf8e'}`,
            color: '#ededed',
            padding: '12px 16px',
            borderRadius: '10px',
            boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
            fontSize: '13px',
            fontWeight: 500
          }}
        >
          {toast.msg}
        </div>
      )}
    </div>
  )
}
