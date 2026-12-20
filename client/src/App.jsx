import React, { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard, Users, FileSpreadsheet, BookOpen, MessageSquareShare,
  BookMarked, Smartphone, Atom
} from 'lucide-react';
import Dashboard from './pages/Dashboard.jsx';
import ClassesStudents from './pages/ClassesStudents.jsx';
import StudentDetail from './pages/StudentDetail.jsx';
import ExamsHub from './pages/ExamsHub.jsx';
import CoursesPrep from './pages/CoursesPrep.jsx';
import FeedbackExports from './pages/FeedbackExports.jsx';
import KnowledgeManager from './pages/KnowledgeManager.jsx';
import MobileCapture from './pages/MobileCapture.jsx';
import QrModal from './components/QrModal.jsx';

const NAV_ITEMS = [
  { id: 'dashboard', label: '教研总览', icon: LayoutDashboard },
  { id: 'classes', label: '6人小班 & 1v1', icon: Users },
  { id: 'exams', label: '考试与考情矩阵', icon: FileSpreadsheet },
  { id: 'courses', label: '课程设计与备课', icon: BookOpen },
  { id: 'feedback', label: '反馈报告与导出', icon: MessageSquareShare },
  { id: 'knowledge', label: '初/高中物理知识树', icon: BookMarked }
];

const VALID_PAGES = new Set(NAV_ITEMS.map((item) => item.id));

function parseHashRoute(rawHash) {
  const cleaned = String(rawHash || '').replace(/^#\/?/, '').replace(/\/+$/, '');
  if (!cleaned) {
    return { page: 'dashboard', studentId: null };
  }
  const studentMatch = cleaned.match(/^students\/([1-9]\d*)$/);
  if (studentMatch) {
    return { page: 'student_detail', studentId: Number(studentMatch[1]) };
  }
  if (VALID_PAGES.has(cleaned)) {
    return { page: cleaned, studentId: null };
  }
  return { page: 'dashboard', studentId: null };
}

function buildHashRoute(page, studentId = null) {
  if (page === 'student_detail' && studentId) {
    return `#/students/${studentId}`;
  }
  return `#/${VALID_PAGES.has(page) ? page : 'dashboard'}`;
}

function DesktopApp() {
  const initialRoute = typeof window !== 'undefined'
    ? parseHashRoute(window.location.hash)
    : { page: 'dashboard', studentId: null };

  const [page, setPage] = useState(initialRoute.page);
  const [selectedStudentId, setSelectedStudentId] = useState(initialRoute.studentId);
  const [navPayload, setNavPayload] = useState(null);
  const [qrOpen, setQrOpen] = useState(false);
  const programmaticHashRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (!window.location.hash) {
      window.history.replaceState(null, '', buildHashRoute(initialRoute.page, initialRoute.studentId));
    }
    const handleHashChange = () => {
      const currentHash = window.location.hash;
      const next = parseHashRoute(currentHash);
      setPage(next.page);
      setSelectedStudentId(next.studentId);
      if (programmaticHashRef.current === currentHash) {
        programmaticHashRef.current = null;
      } else {
        setNavPayload(null);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const navigate = (targetPage, payload = null) => {
    const nextHash = buildHashRoute(targetPage, null);
    setSelectedStudentId(null);
    setNavPayload(payload);
    setPage(targetPage);
    if (typeof window !== 'undefined' && window.location.hash !== nextHash) {
      programmaticHashRef.current = nextHash;
      window.location.hash = nextHash;
    }
  };

  const openStudent = (stuId) => {
    const idNum = Number(stuId);
    const nextHash = buildHashRoute('student_detail', idNum);
    setSelectedStudentId(idNum);
    setNavPayload(null);
    setPage('student_detail');
    if (typeof window !== 'undefined' && window.location.hash !== nextHash) {
      programmaticHashRef.current = nextHash;
      window.location.hash = nextHash;
    }
  };

  const pageTitle = page === 'student_detail'
    ? '学生多维学情画像'
    : (NAV_ITEMS.find((n) => n.id === page)?.label || 'Physics TeachOS');

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Left Sidebar */}
      <aside className="w-60 shrink-0 bg-slate-950 text-slate-200 hidden md:flex flex-col border-r border-slate-800">
        <div className="px-5 py-5 border-b border-slate-800/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 flex items-center justify-center">
              <Atom className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-white text-sm tracking-tight">Physics TeachOS</div>
              <div className="text-[11px] text-slate-400">初/高中物理 · 6人班 & 1v1</div>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = page === item.id || (page === 'student_detail' && item.id === 'classes');
            return (
              <button
                key={item.id}
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition ${
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800/80">
          <button
            onClick={() => setQrOpen(true)}
            className="w-full py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-amber-300 flex items-center justify-center gap-2 transition"
          >
            <Smartphone className="w-4 h-4" />
            手机扫码拍照采集
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h1 className="font-bold text-slate-900 text-base">{pageTitle}</h1>
            <span className="hidden sm:inline-block text-[11px] bg-slate-100 text-slate-600 px-2.5 py-0.5 rounded-full">
              本地 SQLite · 反重力直连分析
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setQrOpen(true)}
              className="px-3.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <Smartphone className="w-4 h-4" />手机扫码采集
            </button>
          </div>
        </header>

        {/* Mobile quick nav bar if opened on small tablet */}
        <div className="md:hidden flex overflow-x-auto gap-1.5 px-4 py-2 bg-white border-b border-slate-200">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => navigate(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 ${page === item.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <main className="flex-1 p-5 lg:p-6 max-w-[1440px] w-full mx-auto">
          {page === 'dashboard' && <Dashboard onNavigate={navigate} onOpenQr={() => setQrOpen(true)} />}
          {page === 'classes' && <ClassesStudents onSelectStudent={openStudent} onNavigate={navigate} />}
          {page === 'student_detail' && <StudentDetail studentId={selectedStudentId} onBack={() => navigate('classes')} onNavigate={navigate} />}
          {page === 'exams' && <ExamsHub initialFilter={navPayload} onSelectStudent={openStudent} onNavigate={navigate} />}
          {page === 'courses' && <CoursesPrep initialTarget={navPayload} />}
          {page === 'feedback' && <FeedbackExports initialTarget={navPayload} />}
          {page === 'knowledge' && <KnowledgeManager />}
        </main>
      </div>

      <QrModal open={qrOpen} onClose={() => setQrOpen(false)} />
    </div>
  );
}

export default function App() {
  // Route /m directly to the dedicated Mobile-First Capture Studio!
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/m')) {
    return <MobileCapture />;
  }
  return <DesktopApp />;
}
