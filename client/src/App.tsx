import { Suspense, lazy, useEffect } from "react";
import { Link, Redirect, Route, Switch, useLocation } from "wouter";
import { LayoutAplicativo } from "./components/LayoutAplicativo";
import { useAuth } from "./context/AuthContext";
import Login from "./pages/Login";
import CreateAccount from "./pages/CreateAccount";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import { SemAcesso } from "./components/SemAcesso";
import { EstadoVazio } from "./components/EstadoVazio";
import { podeAbrirRota } from "./lib/permissoes-ui";

// Code-splitting por rota: reduz JS inicial e melhora TTI/FID em conexoes lentas.
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Transactions = lazy(() => import("./pages/Transactions"));
const PaymentMethods = lazy(() => import("./pages/PaymentMethods"));
const AnnualView = lazy(() => import("./pages/AnnualView"));
const Goals = lazy(() => import("./pages/Goals"));
const Investments = lazy(() => import("./pages/Investments"));
const Recurrences = lazy(() => import("./pages/Recurrences"));
const Categories = lazy(() => import("./pages/Categories"));
const AcessosUsuarios = lazy(() => import("./pages/acessos/AcessosUsuarios"));
const AcessosGrupos = lazy(() => import("./pages/acessos/AcessosGrupos"));
const AcessosAuditoria = lazy(() => import("./pages/acessos/AcessosAuditoria"));

const TITULOS: Record<string, string> = {
  "/": "Visão do mês",
  "/transactions": "Lançamentos",
  "/payment-methods": "Formas de pagamento",
  "/annual": "Panorama Anual",
  "/goals": "Metas",
  "/investments": "Investimentos",
  "/recurrences": "Recorrências",
  "/categories": "Categorias",
  "/acessos/usuarios": "Acessos · Usuários",
  "/acessos/grupos": "Acessos · Grupos e permissões",
  "/acessos/auditoria": "Acessos · Auditoria",
  "/criar-conta": "Criar conta",
  "/esqueci-senha": "Esqueci a senha",
  "/redefinir-senha": "Redefinir senha",
};

export default function App() {
  const { usuario, carregando, pode } = useAuth();
  const [location] = useLocation();

  useEffect(() => {
    const rotasPublicas = ["/criar-conta", "/esqueci-senha", "/redefinir-senha"];
    const tela = !usuario
      ? (rotasPublicas.includes(location) ? TITULOS[location] : "Entrar")
      : (TITULOS[location] ?? "Página não encontrada");
    document.title = `${tela} · Meu Controle`;
  }, [location, usuario]);

  if (carregando) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-background text-sm text-muted-foreground">
        Carregando...
      </div>
    );
  }

  if (!usuario) {
    return (
      <Switch>
        <Route path="/criar-conta" component={CreateAccount} />
        <Route path="/esqueci-senha" component={ForgotPassword} />
        <Route path="/redefinir-senha" component={ResetPassword} />
        <Route component={Login} />
      </Switch>
    );
  }

  return (
    <LayoutAplicativo>
      <Suspense fallback={<div className="surface-card p-5 mt-8">Carregando...</div>}>
        {/* Tela aberta pela URL sem a permissao dela: aviso no lugar do conteudo (DEV-447). */}
        {podeAbrirRota(location, pode) ? (
          <Switch>
            <Route path="/" component={Dashboard} />
            <Route path="/transactions" component={Transactions} />
            <Route path="/payment-methods" component={PaymentMethods} />
            <Route path="/annual" component={AnnualView} />
            <Route path="/goals" component={Goals} />
            <Route path="/investments" component={Investments} />
            <Route path="/recurrences" component={Recurrences} />
            <Route path="/categories" component={Categories} />
            <Route path="/acessos/usuarios" component={AcessosUsuarios} />
            <Route path="/acessos/grupos" component={AcessosGrupos} />
            <Route path="/acessos/auditoria" component={AcessosAuditoria} />
            <Route path="/acessos">
              <Redirect to="/acessos/usuarios" replace />
            </Route>
            <Route path="/admin/users">
              <Redirect to="/acessos/usuarios" replace />
            </Route>
            <Route>
              <div className="surface-card max-w-xl mt-8">
                <EstadoVazio
                  humor="pensando"
                  titulo="Não encontrei essa página"
                  texto="O endereço pode ter mudado ou estar digitado errado."
                  acao={
                    <Link href="/" className="btn btn-primario">
                      Ir para a Visão do mês
                    </Link>
                  }
                />
              </div>
            </Route>
          </Switch>
        ) : (
          <SemAcesso />
        )}
      </Suspense>
    </LayoutAplicativo>
  );
}
