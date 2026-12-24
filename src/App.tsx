import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import { Shell } from "./ui/Shell";
import { CadernoShell } from "./ui/CadernoShell";
import { ExperienciaShell } from "./ui/ExperienciaShell";
import { ProjectosShell } from "./ui/ProjectosShell";
import { TasksShell } from "./ui/TasksShell";
import { PomodoroProvider } from "./domain/pomodoroStore";
import { ExperienciaProvider } from "./domain/experienciaStore";
import { ProjectsProvider } from "./domain/projectsStore";
import { RoutinesProvider } from "./domain/routinesStore";
import { StoreProvider } from "./domain/store";
import { TasksProvider } from "./domain/tasksStore";
import { ConfirmProvider } from "./ui/ConfirmDialog";
import { SyncNotice } from "./ui/SyncNotice";
import { UndoProvider } from "./ui/Undo";
import { FloatingPomodoro } from "./ui/FloatingPomodoro";
import { MobileBottomNav } from "./ui/MobileBottomNav";
import { RequireAuth } from "./ui/RequireAuth";
import { Hub } from "./pages/Hub";
import { Experiencia } from "./pages/Experiencia";
import { ExperienciaBiblioteca } from "./pages/ExperienciaBiblioteca";
import { ExperienciaLicoes } from "./pages/ExperienciaLicoes";
import { Projectos } from "./pages/Projectos";
import { Login } from "./pages/Login";
import { Tarefas } from "./pages/Tarefas";
import { TarefasAlertas } from "./pages/TarefasAlertas";
import { TarefasCalendario } from "./pages/TarefasCalendario";
import { TarefasRotina } from "./pages/TarefasRotina";
import { TarefasSistema } from "./pages/TarefasSistema";
import { Eu } from "./pages/Eu";
import { Definicao } from "./pages/Definicao";
import { Orcamento } from "./pages/Orcamento";
import { Contas } from "./pages/Contas";
import { Bancos } from "./pages/Bancos";
import { Cw } from "./pages/Cw";
import { Rove } from "./pages/Rove";
import { Analytics } from "./pages/Analytics";
import { Movimentos } from "./pages/Movimentos";
import { Empresa } from "./pages/Empresa";
import { Decisao } from "./pages/Decisao";
import { Caderno } from "./pages/Caderno";
import type { ReactNode } from "react";

function FinanceLayout() {
  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}

/** Providers de trabalho — Hub, Projectos, Tarefas, Experiência e Finanças (orçamento↔projecto). */
function WorkProviders({ children }: { children: ReactNode }) {
  return (
    <TasksProvider>
      <RoutinesProvider>
        <PomodoroProvider>
          <ProjectsProvider>
            <ExperienciaProvider>{children}</ExperienciaProvider>
          </ProjectsProvider>
        </PomodoroProvider>
      </RoutinesProvider>
    </TasksProvider>
  );
}

function ProtectedApp() {
  return (
    <RequireAuth>
      <ConfirmProvider>
        <UndoProvider>
        <StoreProvider>
          <WorkProviders>
            <div className="app-frame">
              <SyncNotice />
              <Routes>
                <Route path="/" element={<Hub />} />

                <Route path="/tarefas" element={<TasksShell />}>
                  <Route index element={<Tarefas />} />
                  <Route path="calendario" element={<TarefasCalendario />} />
                  <Route path="rotina" element={<TarefasRotina />} />
                  <Route path="alertas" element={<TarefasAlertas />} />
                  <Route path="sistema" element={<TarefasSistema />} />
                  <Route path=":ambito" element={<Tarefas />} />
                </Route>
                <Route path="/projectos" element={<ProjectosShell />}>
                  <Route index element={<Projectos />} />
                  <Route path=":ambito" element={<Projectos />} />
                </Route>
                <Route path="/experiencia" element={<ExperienciaShell />}>
                  <Route index element={<Experiencia />} />
                  <Route path="roadmap" element={<Experiencia />} />
                  <Route path="biblioteca" element={<ExperienciaBiblioteca />} />
                  <Route path="licoes" element={<ExperienciaLicoes />} />
                  <Route path="arquivo" element={<Experiencia />} />
                </Route>

                <Route path="/caderno" element={<CadernoShell />}>
                  <Route index element={<Caderno />} />
                </Route>

                <Route element={<FinanceLayout />}>
                  <Route path="/eu" element={<Eu />} />
                  <Route path="/definicao" element={<Definicao />} />
                  <Route path="/orcamento" element={<Orcamento />} />
                  <Route path="/contas" element={<Contas />} />
                  <Route path="/bancos" element={<Bancos />} />
                  <Route path="/pds" element={<Cw />} />
                  <Route path="/plural" element={<Rove />} />
                  <Route path="/picasso" element={<Empresa entity="picasso" />} />
                  <Route path="/ph" element={<Empresa entity="ph" />} />
                  <Route path="/e/:companyId" element={<Empresa />} />
                  <Route path="/cw" element={<Navigate to="/pds" replace />} />
                  <Route path="/rove" element={<Navigate to="/plural" replace />} />
                  <Route path="/analytics" element={<Analytics />} />
                  <Route path="/movimentos" element={<Movimentos />} />
                  <Route path="/decisao" element={<Decisao />} />
                  <Route path="/assistente" element={<Navigate to="/eu" replace />} />
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              <FloatingPomodoro />
              <MobileBottomNav />
            </div>
          </WorkProviders>
        </StoreProvider>
        </UndoProvider>
      </ConfirmProvider>
    </RequireAuth>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/*" element={<ProtectedApp />} />
    </Routes>
  );
}
