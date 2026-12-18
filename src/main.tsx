import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import CalendarPage from './CalendarPage';
import LoginPage from './LoginPage';
import './styles.css';

const HRPreview = React.lazy(() => import('./HRPreview'));
const EngineerWorkspace = React.lazy(() => import('./EngineerWorkspace'));
const previewParams = new URLSearchParams(window.location.search);
const showHRPreview = previewParams.get('hr-preview') === '1';
const showEngineerPreview = previewParams.get('engineer-preview') === '1';
const showCalendarEditorPreview = previewParams.get('calendar-editor-preview') === '1';
const showEmployeePreview = previewParams.get('employee-preview') === '1';

// Brief brand reveal, counted from the first splash frame rather than
// adding a fixed delay after the application has loaded.
const MIN_SPLASH_MS = 1800;
function installPressFeedback(){
  const selector='.app-shell button,.login-screen button,.live-register button,.app-update-sheet button,.dev-sites-sheet button,.attendance-picker-sheet button';
  const pressed=new Map<number,{el:HTMLElement;at:number}>();
  const timers=new Map<HTMLElement,number>();
  const down=(event:PointerEvent)=>{
    if(event.button!==0||!(event.target instanceof Element))return;
    const el=event.target.closest<HTMLElement>(selector);
    if(!el||el.matches(':disabled,[aria-disabled="true"]'))return;
    window.clearTimeout(timers.get(el));timers.delete(el);
    el.classList.add('employee-pressed');
    pressed.set(event.pointerId,{el,at:performance.now()});
  };
  const release=(event:PointerEvent)=>{
    const entry=pressed.get(event.pointerId);if(!entry)return;
    pressed.delete(event.pointerId);
    const delay=event.type==='pointercancel'?0:Math.max(0,100-(performance.now()-entry.at));
    const timer=window.setTimeout(()=>{entry.el.classList.remove('employee-pressed');timers.delete(entry.el);},delay);
    timers.set(entry.el,timer);
  };
  const clear=()=>{for(const {el} of pressed.values())el.classList.remove('employee-pressed');pressed.clear();for(const [el,timer] of timers){window.clearTimeout(timer);el.classList.remove('employee-pressed');}timers.clear();};
  document.addEventListener('pointerdown',down,true);document.addEventListener('pointerup',release,true);document.addEventListener('pointercancel',release,true);window.addEventListener('blur',clear);
  return()=>{clear();document.removeEventListener('pointerdown',down,true);document.removeEventListener('pointerup',release,true);document.removeEventListener('pointercancel',release,true);window.removeEventListener('blur',clear);};
}
function BootReady({ children }: { children: React.ReactNode }) {
  React.useEffect(()=>installPressFeedback(),[]);
  React.useLayoutEffect(() => {
    const splash = document.getElementById('startup-splash');
    if (!splash) return;
    const appRoot = document.getElementById('root');
    if (appRoot) appRoot.inert = true;
    let timer = 0;
    let fadeTimer = 0;
    const removeSplash = () => {
      window.clearTimeout(fadeTimer);
      splash.removeEventListener('transitionend', onFadeEnd);
      splash.remove();
      delete document.documentElement.dataset.splashTheme;
      if (appRoot) appRoot.inert = false;
    };
    const onFadeEnd = (event: TransitionEvent) => {
      if (event.target === splash && event.propertyName === 'opacity') removeSplash();
    };
    const frame = window.requestAnimationFrame(() => {
      const now = performance.now();
      const recorded = Number(splash.dataset.firstFrame);
      const started = Number.isFinite(recorded) ? recorded : now;
      const remaining = Math.max(0, MIN_SPLASH_MS - (now - started));
      const finish = () => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          removeSplash();
          return;
        }
        splash.addEventListener('transitionend', onFadeEnd);
        splash.classList.add('is-exiting');
        // Safari can skip transitionend when the app is backgrounded.
        fadeTimer = window.setTimeout(removeSplash, 420);
      };
      if (remaining > 0) timer = window.setTimeout(finish, remaining);
      else finish();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      window.clearTimeout(fadeTimer);
      splash.removeEventListener('transitionend', onFadeEnd);
      splash.classList.remove('is-exiting');
      if (appRoot) appRoot.inert = false;
    };
  }, []);
  return <>{children}</>;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {showCalendarEditorPreview ? <BootReady><div className="app-shell" data-period="day"><CalendarPage now={new Date()} editorPreview onClose={()=>{location.href=import.meta.env.BASE_URL;}}/></div></BootReady> : showEngineerPreview ? <React.Suspense fallback={null}><BootReady><EngineerWorkspace preview account={{role:'engineer',active:true,code:'DEMO',firstName:'วิศวกร',lastName:'ทดลอง'}} onBack={()=>{location.href=import.meta.env.BASE_URL;}}/></BootReady></React.Suspense> : showHRPreview
      ? <React.Suspense fallback={null}><BootReady><HRPreview /></BootReady></React.Suspense>
      : <BootReady>{showEmployeePreview ? <App /> : <LoginPage />}</BootReady>}
  </React.StrictMode>,
);
