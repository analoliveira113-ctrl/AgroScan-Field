import { useEffect, useMemo, useState } from 'react'
import {
  Sprout, Leaf, Camera, MapPin, Bell, LogOut, Plus, RefreshCw,
  Trash2, Pencil, X, CheckCircle2, AlertTriangle, CloudUpload,
  LockKeyhole, Mail, Eye, EyeOff, Crosshair, ImagePlus
} from 'lucide-react'
import { Camera as CapacitorCamera, CameraResultType, CameraSource } from '@capacitor/camera'
import { Geolocation } from '@capacitor/geolocation'
import { LocalNotifications } from '@capacitor/local-notifications'
import { Capacitor } from '@capacitor/core'
import { isSupabaseConfigured, supabase } from './lib/supabase.js'

const BUCKET = 'fotos-lavoura'
const emptyForm = { cultura: '', nivel_infestacao: 'Baixo', foto: null, latitude: '', longitude: '' }

function App() {
  const [session, setSession] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authMode, setAuthMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [authMessage, setAuthMessage] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [records, setRecords] = useState([])
  const [loadingRecords, setLoadingRecords] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!supabase) { setAuthLoading(false); return }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setAuthLoading(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (session) loadRecords()
    else setRecords([])
  }, [session])

  const criticalCount = useMemo(
    () => records.filter((item) => item.nivel_infestacao === 'Crítico').length,
    [records]
  )

  async function handleAuth(event) {
    event.preventDefault()
    setAuthMessage('')
    setAuthBusy(true)
    try {
      const method = authMode === 'login' ? 'signInWithPassword' : 'signUp'
      const { data, error: authError } = await supabase.auth[method]({
        email: email.trim(),
        password,
      })
      if (authError) throw authError
      if (authMode === 'cadastro' && !data.session) {
        setAuthMessage('Cadastro realizado! Confira seu e-mail para confirmar a conta antes de entrar.')
      } else {
        setAuthMessage('Acesso realizado com sucesso.')
      }
    } catch (err) {
      setAuthMessage(err.message || 'Não foi possível autenticar.')
    } finally {
      setAuthBusy(false)
    }
  }

  async function logout() {
    await supabase.auth.signOut()
  }

  async function loadRecords() {
    if (!supabase || !session?.user?.id) return
    setLoadingRecords(true)
    setError('')
    const { data, error: queryError } = await supabase
      .from('pragas_registros')
      .select('*')
      .order('criado_em', { ascending: false })
    if (queryError) setError(`Erro ao carregar registros: ${queryError.message}`)
    else setRecords(data || [])
    setLoadingRecords(false)
  }

  async function capturePhoto() {
    setError('')
    try {
      const photo = await CapacitorCamera.getPhoto({
        quality: 85,
        allowEditing: false,
        resultType: CameraResultType.Uri,
        source: CameraSource.Camera,
      })
      const response = await fetch(photo.webPath)
      const blob = await response.blob()
      setForm((current) => ({ ...current, foto: blob, fotoPreview: photo.webPath }))
    } catch (err) {
      if (err.message?.toLowerCase().includes('cancel')) return
      setError(`Não foi possível abrir a câmera: ${err.message}`)
    }
  }

  async function getLocation() {
    setError('')
    try {
      const permission = await Geolocation.requestPermissions()
      if (permission.location === 'denied' || permission.location === 'deniedForever') {
        throw new Error('Permissão de localização negada. Ative o GPS nas configurações do aparelho.')
      }
      const position = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: 20000,
        maximumAge: 0,
      })
      setForm((current) => ({
        ...current,
        latitude: String(position.coords.latitude),
        longitude: String(position.coords.longitude),
      }))
    } catch (err) {
      setError(`Não foi possível obter o GPS: ${err.message}`)
    }
  }

  async function notifyCritical() {
    try {
      const permission = await LocalNotifications.requestPermissions()
      if (permission.display !== 'granted') {
        setNotice('Registro salvo, mas a permissão de notificação não foi concedida.')
        return
      }
      await LocalNotifications.schedule({
        notifications: [{
          id: Math.floor(Date.now() % 2147483647),
          title: '⚠️ Infestação crítica detectada!',
          body: 'Uma amostra foi registrada com nível de infestação Crítico. Verifique o talhão.',
          schedule: { at: new Date(Date.now() + 500) },
          sound: undefined,
        }],
      })
    } catch (err) {
      setNotice(`Registro salvo. Não foi possível emitir a notificação: ${err.message}`)
    }
  }

  async function saveRecord(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    if (!form.cultura.trim()) return setError('Informe a cultura.')
    if (!editingId && !form.foto) return setError('Tire uma foto da folha antes de salvar.')
    if (form.latitude === '' || form.longitude === '') return setError('Capture a localização GPS antes de salvar.')
    setSaving(true)
    try {
      let fotoUrl = editingId ? records.find((item) => item.id === editingId)?.foto_url : null
      if (form.foto) {
        const filePath = `${session.user.id}/${Date.now()}-${crypto.randomUUID()}.jpg`
        const { error: uploadError } = await supabase.storage
          .from(BUCKET)
          .upload(filePath, form.foto, { contentType: 'image/jpeg', upsert: false })
        if (uploadError) throw new Error(`Falha no upload da foto: ${uploadError.message}`)
        const { data: publicData } = supabase.storage.from(BUCKET).getPublicUrl(filePath)
        fotoUrl = publicData.publicUrl
      }

      const payload = {
        user_id: session.user.id,
        cultura: form.cultura.trim(),
        nivel_infestacao: form.nivel_infestacao,
        foto_url: fotoUrl,
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
      }

      const result = editingId
        ? await supabase.from('pragas_registros').update(payload).eq('id', editingId).select().single()
        : await supabase.from('pragas_registros').insert(payload).select().single()

      if (result.error) throw result.error
      const wasCritical = form.nivel_infestacao === 'Crítico'
      setForm(emptyForm)
      setEditingId(null)
      setNotice(editingId ? 'Registro atualizado!' : 'Amostra salva com sucesso!')
      await loadRecords()
      if (wasCritical && !editingId) await notifyCritical()
    } catch (err) {
      setError(err.message || 'Erro ao salvar o registro.')
    } finally {
      setSaving(false)
    }
  }

  function editRecord(record) {
    setEditingId(record.id)
    setForm({
      cultura: record.cultura,
      nivel_infestacao: record.nivel_infestacao,
      foto: null,
      fotoPreview: record.foto_url,
      latitude: String(record.latitude),
      longitude: String(record.longitude),
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function deleteRecord(record) {
    if (!window.confirm('Deseja realmente excluir este registro?')) return
    setError('')
    const { error: deleteError } = await supabase
      .from('pragas_registros').delete().eq('id', record.id)
    if (deleteError) setError(`Não foi possível excluir: ${deleteError.message}`)
    else {
      setNotice('Registro excluído.')
      await loadRecords()
    }
  }

  function cancelEdit() {
    setEditingId(null)
    setForm(emptyForm)
  }

  if (!isSupabaseConfigured) return <SetupScreen />
  if (authLoading) return <LoadingScreen />
  if (!session) return (
    <AuthScreen
      mode={authMode} setMode={setAuthMode}
      email={email} setEmail={setEmail}
      password={password} setPassword={setPassword}
      showPassword={showPassword} setShowPassword={setShowPassword}
      message={authMessage} busy={authBusy} onSubmit={handleAuth}
    />
  )

  return (
    <div className="min-h-screen bg-[#f4f7f1]">
      <header className="bg-[#173f2a] text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-[#d8edb8] p-2 text-[#173f2a]"><Sprout size={25} /></div>
            <div><p className="text-lg font-black tracking-tight">AgroScan <span className="text-[#c9e7a4]">Field</span></p><p className="text-xs text-green-100/75">Monitoramento de pragas</p></div>
          </div>
          <button onClick={logout} className="flex items-center gap-2 rounded-xl border border-white/20 px-3 py-2 text-sm hover:bg-white/10"><LogOut size={16}/> Sair</button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <section className="mb-6 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <p className="mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-[.16em] text-[#64805f]"><Leaf size={15}/> Painel de campo</p>
            <h1 className="text-3xl font-black tracking-tight text-[#173f2a] sm:text-4xl">Olá, técnico! <span>🌱</span></h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-[#617266]">Registre amostras, acompanhe os níveis de infestação e mantenha os dados do talhão organizados.</p>
          </div>
          <div className="rounded-2xl border border-[#e1e9da] bg-white px-5 py-3 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#758475]">Amostras registradas</p>
            <p className="text-3xl font-black text-[#173f2a]">{records.length}</p>
            <p className="text-xs text-[#a65a24]">{criticalCount} com nível crítico</p>
          </div>
        </section>

        {(notice || error) && <div className={`mb-5 flex items-start gap-2 rounded-xl border p-3 text-sm ${error ? 'border-red-200 bg-red-50 text-red-800' : 'border-green-200 bg-green-50 text-green-800'}`}><span>{error ? <AlertTriangle size={18}/> : <CheckCircle2 size={18}/>}</span><span className="flex-1">{error || notice}</span><button onClick={() => {setError('');setNotice('')}}><X size={16}/></button></div>}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <section className="rounded-3xl border border-[#e2e9dc] bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-5 flex items-center justify-between">
              <div><p className="text-xs font-bold uppercase tracking-widest text-[#7c9274]">{editingId ? 'Editar amostra' : 'Novo registro'}</p><h2 className="mt-1 text-xl font-black text-[#173f2a]">{editingId ? 'Atualizar ocorrência' : 'Registrar ocorrência'}</h2></div>
              <div className="rounded-2xl bg-[#edf5e5] p-3 text-[#397044]"><ImagePlus size={23}/></div>
            </div>

            <form onSubmit={saveRecord} className="space-y-4">
              <label className="block"><span className="mb-1.5 block text-sm font-bold text-[#354b3b]">Cultura plantada</span><input value={form.cultura} onChange={(e) => setForm({...form, cultura:e.target.value})} placeholder="Ex.: Soja, milho, café..." className="w-full rounded-xl border border-[#dce5d7] bg-[#fbfcfa] px-4 py-3 outline-none transition focus:border-[#4c8754] focus:ring-2 focus:ring-[#4c8754]/15" required /></label>
              <label className="block"><span className="mb-1.5 block text-sm font-bold text-[#354b3b]">Nível de infestação</span><select value={form.nivel_infestacao} onChange={(e) => setForm({...form, nivel_infestacao:e.target.value})} className="w-full rounded-xl border border-[#dce5d7] bg-[#fbfcfa] px-4 py-3 outline-none focus:border-[#4c8754]"><option>Baixo</option><option>Moderado</option><option>Alto</option><option>Crítico</option></select></label>

              <div>
                <span className="mb-1.5 block text-sm font-bold text-[#354b3b]">Fotografia da folha</span>
                {form.fotoPreview ? <div className="relative overflow-hidden rounded-2xl border border-[#dce5d7]"><img src={form.fotoPreview} alt="Prévia da amostra" className="h-48 w-full object-cover"/><button type="button" onClick={() => setForm({...form, foto:null, fotoPreview:''})} className="absolute right-3 top-3 rounded-full bg-white p-2 text-[#294833] shadow"><X size={16}/></button></div> : <div className="flex min-h-36 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#cbdac5] bg-[#f8fbf5] px-4 text-center"><Camera className="mb-2 text-[#54805a]" size={28}/><p className="text-sm font-semibold text-[#405844]">Fotografe a folha com sinais de pragas</p><p className="mt-1 text-xs text-[#849184]">A câmera do dispositivo será aberta</p></div>}
                <button type="button" onClick={capturePhoto} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-[#b8cfb2] bg-[#eff6e9] px-4 py-3 font-bold text-[#285a35] hover:bg-[#e5f0dc]"><Camera size={18}/> {form.fotoPreview ? 'Tirar outra foto' : 'Abrir câmera'}</button>
              </div>

              <div className="rounded-2xl bg-[#f5f8f2] p-4">
                <div className="mb-3 flex items-center justify-between"><div><p className="text-sm font-bold text-[#354b3b]">Localização GPS</p><p className="text-xs text-[#7e8c7c]">Coordenadas da amostra</p></div><MapPin className="text-[#54805a]" size={22}/></div>
                <button type="button" onClick={getLocation} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#e3edda] px-4 py-3 font-bold text-[#285a35] hover:bg-[#d9e8ce]"><Crosshair size={18}/> Capturar localização atual</button>
                {form.latitude !== '' && <div className="mt-3 grid grid-cols-2 gap-2 text-xs"><div className="rounded-lg bg-white p-2"><span className="block text-[#859283]">Latitude</span><strong className="break-all text-[#294833]">{form.latitude}</strong></div><div className="rounded-lg bg-white p-2"><span className="block text-[#859283]">Longitude</span><strong className="break-all text-[#294833]">{form.longitude}</strong></div></div>}
              </div>

              <div className="flex gap-2 pt-1">
                {editingId && <button type="button" onClick={cancelEdit} className="rounded-xl border border-[#dce5d7] px-4 py-3 font-bold text-[#536555]">Cancelar</button>}
                <button disabled={saving} type="submit" className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#245b35] px-4 py-3 font-bold text-white shadow-sm hover:bg-[#19482a]">{saving ? <RefreshCw className="animate-spin" size={18}/> : <CloudUpload size={18}/>} {saving ? 'Salvando...' : editingId ? 'Salvar alterações' : 'Salvar amostra'}</button>
              </div>
              <p className="text-center text-xs leading-5 text-[#879285]">Amostras com nível <strong>Crítico</strong> geram uma notificação local no dispositivo.</p>
            </form>
          </section>

          <section className="rounded-3xl border border-[#e2e9dc] bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-5 flex items-center justify-between"><div><p className="text-xs font-bold uppercase tracking-widest text-[#7c9274]">Histórico</p><h2 className="mt-1 text-xl font-black text-[#173f2a]">Amostras recentes</h2></div><button onClick={loadRecords} className="rounded-xl border border-[#e0e8dc] p-2 text-[#54715a] hover:bg-[#f4f8f1]" title="Atualizar"><RefreshCw size={18}/></button></div>
            {loadingRecords ? <div className="py-12 text-center text-sm text-[#788678]">Carregando registros...</div> : records.length === 0 ? <div className="rounded-2xl bg-[#f7faf4] px-5 py-12 text-center"><Sprout className="mx-auto mb-3 text-[#8aa781]" size={34}/><p className="font-bold text-[#405844]">Nenhuma amostra ainda</p><p className="mt-1 text-sm text-[#829080]">Seus registros aparecerão aqui depois de salvar.</p></div> : <div className="space-y-3">{records.map((record) => <RecordCard key={record.id} record={record} onEdit={editRecord} onDelete={deleteRecord}/>)}</div>}
          </section>
        </div>
        <footer className="safe-bottom py-8 text-center text-xs text-[#93a08f]">AgroScan Field · Monitoramento inteligente no campo</footer>
      </main>
    </div>
  )
}

function RecordCard({ record, onEdit, onDelete }) {
  const color = record.nivel_infestacao === 'Crítico' ? 'bg-red-100 text-red-800' : record.nivel_infestacao === 'Alto' ? 'bg-orange-100 text-orange-800' : record.nivel_infestacao === 'Moderado' ? 'bg-yellow-100 text-yellow-800' : 'bg-green-100 text-green-800'
  return <article className="overflow-hidden rounded-2xl border border-[#e5ebdf] bg-white">
    <div className="flex gap-3 p-3">
      {record.foto_url ? <img src={record.foto_url} alt={`Amostra de ${record.cultura}`} className="h-24 w-24 shrink-0 rounded-xl object-cover"/> : <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl bg-[#eff5e9] text-[#7c9874]"><Leaf size={28}/></div>}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2"><h3 className="font-extrabold text-[#294833]">{record.cultura}</h3><span className={`rounded-full px-2 py-1 text-[10px] font-extrabold ${color}`}>{record.nivel_infestacao}</span></div>
        <p className="mt-2 text-xs text-[#7c8b7a]">{new Date(record.criado_em).toLocaleString('pt-BR')}</p>
        <p className="mt-1 break-all text-[11px] text-[#758574]">GPS: {record.latitude}, {record.longitude}</p>
        <div className="mt-2 flex gap-3"><button onClick={() => onEdit(record)} className="flex items-center gap-1 text-xs font-bold text-[#397044]"><Pencil size={13}/> Editar</button><button onClick={() => onDelete(record)} className="flex items-center gap-1 text-xs font-bold text-red-600"><Trash2 size={13}/> Excluir</button></div>
      </div>
    </div>
  </article>
}

function AuthScreen({ mode, setMode, email, setEmail, password, setPassword, showPassword, setShowPassword, message, busy, onSubmit }) {
  return <div className="flex min-h-screen items-center justify-center bg-[#edf3e8] px-4 py-10">
    <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-xl shadow-[#183326]/10">
      <div className="bg-[#173f2a] px-8 py-9 text-white"><div className="mb-5 inline-flex rounded-2xl bg-[#d8edb8] p-3 text-[#173f2a]"><Sprout size={30}/></div><p className="text-sm font-bold uppercase tracking-[.18em] text-[#c9e7a4]">AgroScan Field</p><h1 className="mt-2 text-3xl font-black">{mode === 'login' ? 'Bem-vindo de volta' : 'Criar conta'}</h1><p className="mt-2 text-sm text-green-100/80">Monitoramento de pragas em lavouras.</p></div>
      <form onSubmit={onSubmit} className="space-y-4 p-8">
        <label className="block"><span className="mb-1.5 block text-sm font-bold text-[#354b3b]">E-mail</span><div className="flex items-center gap-2 rounded-xl border border-[#dce5d7] px-3 focus-within:border-[#4c8754]"><Mail className="text-[#82947f]" size={18}/><input type="email" value={email} onChange={(e)=>setEmail(e.target.value)} placeholder="voce@email.com" className="w-full py-3 outline-none" required/></div></label>
        <label className="block"><span className="mb-1.5 block text-sm font-bold text-[#354b3b]">Senha</span><div className="flex items-center gap-2 rounded-xl border border-[#dce5d7] px-3 focus-within:border-[#4c8754]"><LockKeyhole className="text-[#82947f]" size={18}/><input type={showPassword?'text':'password'} value={password} onChange={(e)=>setPassword(e.target.value)} placeholder="Mínimo de 6 caracteres" minLength={6} className="w-full py-3 outline-none" required/><button type="button" onClick={()=>setShowPassword(!showPassword)} className="text-[#82947f]">{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label>
        {message && <p className="rounded-xl bg-[#f2f7ed] p-3 text-sm text-[#426447]">{message}</p>}
        <button disabled={busy} className="w-full rounded-xl bg-[#245b35] px-4 py-3.5 font-extrabold text-white hover:bg-[#19482a]">{busy?'Aguarde...':mode==='login'?'Entrar':'Criar minha conta'}</button>
        <p className="text-center text-sm text-[#788678]">{mode==='login'?'Ainda não tem conta?':'Já possui uma conta?'} <button type="button" onClick={()=>setMode(mode==='login'?'cadastro':'login')} className="font-extrabold text-[#397044]">{mode==='login'?'Cadastre-se':'Fazer login'}</button></p>
      </form>
    </div>
  </div>
}

function SetupScreen() {
  return <div className="flex min-h-screen items-center justify-center bg-[#edf3e8] p-5"><div className="w-full max-w-xl rounded-3xl bg-white p-8 shadow-xl"><div className="mb-5 inline-flex rounded-2xl bg-[#e5f0dc] p-3 text-[#245b35]"><Sprout size={30}/></div><h1 className="text-2xl font-black text-[#173f2a]">Configure o Supabase</h1><p className="mt-2 text-sm leading-6 text-[#68786a]">O projeto está pronto, mas ainda precisa das credenciais do seu projeto Supabase para habilitar login, banco de dados e armazenamento.</p><ol className="mt-5 list-decimal space-y-3 pl-5 text-sm leading-6 text-[#405844]"><li>Na pasta do projeto, copie <code className="rounded bg-[#f0f4ed] px-1">.env.example</code> e renomeie a cópia para <code className="rounded bg-[#f0f4ed] px-1">.env.local</code>.</li><li>No Supabase, abra <strong>Project Settings → API</strong>.</li><li>Copie a <strong>Project URL</strong> e a chave pública <strong>anon</strong> (ou publishable) para as variáveis do arquivo.</li><li>Salve e reinicie o servidor com <code className="rounded bg-[#f0f4ed] px-1">npm run dev</code>.</li></ol><div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900"><strong>Importante:</strong> nunca coloque a chave service_role no aplicativo. A chave pública é usada com as políticas RLS do SQL incluído.</div><p className="mt-5 text-xs text-[#8a9788]">Depois, execute o arquivo supabase/schema.sql no SQL Editor do Supabase.</p></div></div>
}

function LoadingScreen() {
  return <div className="flex min-h-screen items-center justify-center bg-[#edf3e8] text-[#245b35]"><RefreshCw className="animate-spin" size={28}/><span className="ml-3 font-bold">Carregando AgroScan...</span></div>
}
export default App;