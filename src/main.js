import "./style.css";

import {
  auth,
  db,
  requesterAuth,
  requesterDb,
  signInWithEmailAndPassword,
  signInAnonymously,
  signOut,
  onAuthStateChanged,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updateEmail,
  updatePassword,
  updateProfile
} from "./firebase.js";

import {
  collection,
  addDoc,
  serverTimestamp,
  onSnapshot,
  query,
  orderBy,
  where,
  doc,
  updateDoc,
  deleteDoc
} from "firebase/firestore";

// ==========================================
// CONFIGURAÇÕES
// ==========================================

const ADMIN_UIDS = [
  "ElVDtEn9xbaOAfRpvmgXQlPJ7ZD2",
  "hKqjf4bJjIhI1QgMaEoXHsxx30G3"
];

const ADMIN_EMAIL = "financeiro@solovivoorganicos.com.br";

const app = document.querySelector("#app");

let todasSolicitacoes = [];
let cancelarSolicitacoes = null;
let cancelarMinhasSolicitacoes = null;
let filtroStatus = "Todos";
let filtroEmpresa = "Todas";
let termoPesquisa = "";
let rotaAtual = "";
let cancelarObservadorAdmin = null;

function isAdmin(usuario = auth.currentUser) {
  return !!usuario && ADMIN_UIDS.includes(usuario.uid);
}

// ==========================================
// FUNÇÕES AUXILIARES
// ==========================================

function escapar(valor) {
  return String(valor ?? "").replace(/[&<>"']/g, caractere => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[caractere]);
}

function dinheiro(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
}

function dataFormatada(valor) {
  if (!valor) return "Não informada";

  const data = valor.toDate
    ? valor.toDate()
    : new Date(`${valor}T12:00:00`);

  if (Number.isNaN(data.getTime())) return "Não informada";

  return data.toLocaleDateString("pt-BR");
}

function dataHora(valor) {
  if (!valor) return "Não informado";

  const data = valor.toDate
    ? valor.toDate()
    : new Date(valor);

  if (Number.isNaN(data.getTime())) return "Não informado";

  return data.toLocaleString("pt-BR");
}

function obterTempo(valor) {
  if (!valor) return 0;

  if (typeof valor.toMillis === "function") {
    return valor.toMillis();
  }

  if (typeof valor.toDate === "function") {
    return valor.toDate().getTime();
  }

  const data = new Date(
    typeof valor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valor)
      ? `${valor}T12:00:00`
      : valor
  );

  return Number.isNaN(data.getTime()) ? 0 : data.getTime();
}

function obterDataPagamento(item) {
  return item.pagoEm || item.dataPagamento || item.criadoEm || null;
}

function classeStatus(status) {
  return {
    Solicitado: "pending",
    Aprovado: "approved",
    Rejeitado: "rejected",
    Pago: "paid"
  }[status] || "pending";
}

function statusBadge(status) {
  return `
    <span class="pc-status ${classeStatus(status)}">
      ${escapar(status || "Solicitado")}
    </span>
  `;
}

function mensagem(container, texto, tipo = "success") {
  if (!container) return;

  container.innerHTML = `
    <div class="pc-message ${tipo}">
      ${escapar(texto)}
    </div>
  `;
}

function pararConsultas() {
  if (cancelarSolicitacoes) {
    cancelarSolicitacoes();
    cancelarSolicitacoes = null;
  }

  if (cancelarMinhasSolicitacoes) {
    cancelarMinhasSolicitacoes();
    cancelarMinhasSolicitacoes = null;
  }
}

// ==========================================
// TEMA
// ==========================================

function aplicarTema() {
  const tema = localStorage.getItem("paycontrol-theme") || "dark";

  document.body.classList.toggle("light-theme", tema === "light");

  const botao = document.querySelector("#theme-toggle");

  if (!botao) return;

  botao.textContent = tema === "light" ? "☾" : "☀";

  botao.onclick = () => {
    const claro = document.body.classList.toggle("light-theme");

    localStorage.setItem(
      "paycontrol-theme",
      claro ? "light" : "dark"
    );

    botao.textContent = claro ? "☾" : "☀";
  };
}

// ==========================================
// LAYOUT
// ==========================================

function layout(conteudo) {
  app.innerHTML = `
    <div class="app-shell">

      <header class="topbar">

        <a href="https://soaresluan857-8.github.io/pagamentos-/" class="brand">
          <div class="brand-icon">P</div>

          <div class="brand-info">
            <strong>PayControl</strong>
            <span>GESTÃO INTELIGENTE DE PAGAMENTOS</span>
          </div>
        </a>

        <div class="topbar-actions">

          <span class="connection-indicator">
            <span class="connection-dot"></span>
            Sistema online
          </span>

          <button
            id="theme-toggle"
            class="theme-toggle"
            type="button"
            title="Alternar tema"
          >☀</button>

        </div>

      </header>

      ${conteudo}

      <footer class="app-footer">
        PayControl · Controle e gestão de pagamentos
      </footer>

    </div>
  `;

  aplicarTema();
}

// ==========================================
// AUTENTICAÇÃO DO SOLICITANTE
// ==========================================

async function autenticarSolicitante() {
  if (requesterAuth.currentUser) {
    return requesterAuth.currentUser;
  }

  const resultado = await signInAnonymously(requesterAuth);

  return resultado.user;
}

// ==========================================
// PÁGINA DO SOLICITANTE
// ==========================================

function renderizarLancamento() {
  rotaAtual = "lancamento";

  pararConsultas();

  layout(`
    <main class="page-content">

      <section class="welcome-section">
        <div>
          <span class="eyebrow">ÁREA DO SOLICITANTE</span>
          <h1>Solicitações de pagamento</h1>
          <p>Registre pagamentos e acompanhe cada etapa da aprovação.</p>
        </div>

        <a href="#/admin" class="btn-secondary">
          Acesso administrativo →
        </a>
      </section>

      <section class="panel">

        <div class="panel-heading">
          <div>
            <span class="eyebrow">NOVO LANÇAMENTO</span>
            <h2>Dados do pagamento</h2>
            <p>Informe os dados corretamente para análise.</p>
          </div>

          <span class="panel-icon">＋</span>
        </div>

        <form id="payment-form">

          <div class="form-grid">

            <div class="field">
              <label for="fornecedor">Nome *</label>
              <input id="fornecedor" name="fornecedor" required placeholder="Digite o nome">
            </div>

            <div class="field">
              <label for="documento">CPF / CNPJ *</label>
              <input id="documento" name="documento" required placeholder="Somente números">
            </div>

            <div class="field">
              <label for="valor">Valor do pagamento *</label>
              <input id="valor" name="valor" type="number" min="0.01" step="0.01" required placeholder="0,00">
            </div>

            <div class="field">
              <label for="dataPagamento">Data do pagamento *</label>
              <input id="dataPagamento" name="dataPagamento" type="date" required>
            </div>

            <div class="field">
              <label for="formaPagamento">Forma de pagamento *</label>
              <select id="formaPagamento" name="formaPagamento" required>
                <option value="">Selecione</option>
                <option value="PIX">PIX</option>
                <option value="Transferência">Transferência</option>
                <option value="Boleto">Boleto</option>
                <option value="Dinheiro">Dinheiro</option>
                <option value="Cartão">Cartão</option>
                <option value="Outro">Outro</option>
              </select>
            </div>

            <div class="field">
              <label for="temNota">Tem nota fiscal? *</label>
              <select id="temNota" name="temNota" required>
                <option value="">Selecione</option>
                <option value="Sim">Sim</option>
                <option value="Não">Não</option>
              </select>
            </div>

            <div class="field">
              <label for="empresaNota">NOTA (opcional)</label>
              <select id="empresaNota" name="empresaNota">
                <option value="">Selecione (opcional)</option>
                <option value="SOLO VIVO">SOLO VIVO</option>
                <option value="REGINALDO">REGINALDO</option>
              </select>
            </div>

            <div class="field span-2">
              <label for="dadosPagamento">Dados para pagamento</label>
              <textarea id="dadosPagamento" name="dadosPagamento" rows="3" placeholder="Chave PIX, banco, agência, conta..."></textarea>
            </div>

            <div class="field span-2">
              <label for="solicitante">Nome do solicitante *</label>
              <input id="solicitante" name="solicitante" required placeholder="Nome de quem está solicitando">
            </div>

            <div class="field span-2">
              <label for="motivo">Justificativa do pagamento *</label>
              <textarea id="motivo" name="motivo" rows="4" required placeholder="Descreva o motivo do pagamento..."></textarea>
            </div>

          </div>

          <div id="form-message"></div>

          <div class="form-actions">
            <button type="submit" id="submit-request" class="btn-primary">
              Enviar solicitação
            </button>
          </div>

        </form>

      </section>

      <section class="panel">

        <div class="panel-heading">
          <div>
            <span class="eyebrow">ACOMPANHAMENTO</span>
            <h2>Minhas solicitações</h2>
            <p>Consulte o status e as observações do administrador.</p>
          </div>
        </div>

        <div id="my-requests">
          <div class="pc-loading">Conectando ao Firebase...</div>
        </div>

      </section>

    </main>
  `);

  configurarFormulario();
  iniciarHistoricoSolicitante();
}

// ==========================================
// ENVIO DA SOLICITAÇÃO
// ==========================================

function configurarFormulario() {
  const formulario = document.querySelector("#payment-form");

  formulario.addEventListener("submit", async evento => {
    evento.preventDefault();

    const botao = document.querySelector("#submit-request");
    const aviso = document.querySelector("#form-message");

    botao.disabled = true;
    botao.textContent = "Enviando solicitação...";

    try {
      const usuario = await autenticarSolicitante();
      const dados = new FormData(formulario);

      const valor = Number(dados.get("valor"));

      if (!Number.isFinite(valor) || valor <= 0) {
        throw new Error("Informe um valor maior que zero.");
      }

      const registro = {
        uid: usuario.uid,
        fornecedor: String(dados.get("fornecedor") || "").trim(),
        documento: String(dados.get("documento") || "").trim(),
        endereco: "",
        valor,
        dataPagamento: String(dados.get("dataPagamento") || ""),
        formaPagamento: String(dados.get("formaPagamento") || ""),
        temNota: String(dados.get("temNota") || ""),
        dadosPagamento: String(dados.get("dadosPagamento") || "").trim(),
        empresaNota: String(dados.get("empresaNota") || ""),
        solicitante: String(dados.get("solicitante") || "").trim(),
        motivo: String(dados.get("motivo") || "").trim(),
        status: "Solicitado",
        criadoEm: serverTimestamp()
      };

      await addDoc(collection(requesterDb, "solicitacoes"), registro);

      formulario.reset();

      mensagem(aviso, "Solicitação enviada com sucesso!", "success");

      iniciarHistoricoSolicitante();

    } catch (erro) {
      console.error("Erro ao enviar:", erro);
      mensagem(aviso, `Erro: ${erro.code || erro.message}`, "error");

    } finally {
      botao.disabled = false;
      botao.textContent = "Enviar solicitação";
    }
  });
}

// ==========================================
// HISTÓRICO DO SOLICITANTE
// ==========================================

async function iniciarHistoricoSolicitante() {
  const container = document.querySelector("#my-requests");

  if (!container) return;

  if (cancelarMinhasSolicitacoes) {
    cancelarMinhasSolicitacoes();
    cancelarMinhasSolicitacoes = null;
  }

  container.innerHTML = `<div class="pc-loading">Autenticando solicitante...</div>`;

  try {
    const usuario = await autenticarSolicitante();
    consultarHistorico(usuario.uid);

  } catch (erro) {
    console.error("Falha na autenticação anônima:", erro);

    container.innerHTML = `
      <div class="pc-message error">
        <strong>Falha na autenticação do solicitante</strong>
        <p>Código: ${escapar(erro.code || "desconhecido")}</p>
        <p>${escapar(erro.message)}</p>
      </div>
    `;
  }
}

function consultarHistorico(uid) {
  const container = document.querySelector("#my-requests");

  if (!container) return;

  const consulta = query(
    collection(requesterDb, "solicitacoes"),
    where("uid", "==", uid)
  );

  cancelarMinhasSolicitacoes = onSnapshot(
    consulta,

    snapshot => {
      const registros = snapshot.docs.map(documento => ({
        id: documento.id,
        ...documento.data()
      }));

      registros.sort((a, b) => {
        const dataA = obterTempo(a.criadoEm);
        const dataB = obterTempo(b.criadoEm);
        return dataB - dataA;
      });

      if (!registros.length) {
        container.innerHTML = `
          <div class="pc-empty">
            <div class="empty-icon">▤</div>
            <strong>Nenhuma solicitação encontrada</strong>
            <p>Seus próximos lançamentos aparecerão nesta área.</p>
          </div>
        `;
        return;
      }

      container.innerHTML = registros.map(item => `
        <article class="pc-request">

          <div class="pc-request-header">
            <div>
              <h3>${escapar(item.fornecedor)}</h3>
              <span class="secure-note">${escapar(item.solicitante)}</span>
            </div>

            ${statusBadge(item.status)}
          </div>

          <div class="pc-request-grid">

            <div>
              <small>Valor solicitado</small>
              <strong>${dinheiro(item.valor)}</strong>
            </div>
            <div>
              <small>Tem nota fiscal?</small>
              <strong>${escapar(item.temNota || (item.empresaNota ? "Sim" : "Não informado"))}</strong>
            </div>


            <div>
              <small>Empresa da nota</small>
              <strong>${escapar(item.empresaNota || "Não informada")}</strong>
            </div>

            <div>
              <small>Data de pagamento</small>
              ${dataFormatada(item.dataPagamento)}
            </div>

            <div>
              <small>Forma de pagamento</small>
              ${escapar(item.formaPagamento)}
            </div>

            <div>
              <small>Enviado em</small>
              ${dataHora(item.criadoEm)}
            </div>

          </div>

          <details class="pc-detail">
            <summary>Consultar dados completos</summary>
            <p><strong>Tem nota fiscal?:</strong> ${escapar(item.temNota || (item.empresaNota ? "Sim" : "Não informado"))}</p>
            <p><strong>Documento:</strong> ${escapar(item.documento || "Não informado")}</p>
            <p><strong>NOTA:</strong> ${escapar(item.empresaNota || "Não informada")}</p>
            <p><strong>Dados de pagamento:</strong> ${escapar(item.dadosPagamento || "Não informado")}</p>
            <p><strong>Justificativa:</strong> ${escapar(item.motivo || "Não informada")}</p>
          </details>

          ${item.observacaoAdmin ? `
            <div class="pc-note">
              <strong>Retorno do administrador</strong>
              <p>${escapar(item.observacaoAdmin)}</p>
            </div>
          ` : ""}

          ${item.atualizadoEm ? `
            <div class="secure-note">
              Atualizado em ${dataHora(item.atualizadoEm)}
            </div>
          ` : ""}

        </article>
      `).join("");
    },

    erro => {
      console.error("Erro no histórico:", erro);

      container.innerHTML = `
        <div class="pc-message error">
          <strong>Não foi possível carregar suas solicitações.</strong>
          <p>Código: ${escapar(erro.code || "desconhecido")}</p>
          <p>${escapar(erro.message)}</p>
        </div>
      `;
    }
  );
}

// ==========================================
// LOGIN ADMINISTRATIVO
// ==========================================

function renderizarLoginAdmin() {
  rotaAtual = "admin-login";

  pararConsultas();

  layout(`
    <main class="page-content">
      <section class="admin-panel">

        <div class="admin-lock">🔐</div>
        <span class="eyebrow">ACESSO RESTRITO</span>
        <h1>Painel administrativo</h1>
        <p>Entre com sua conta autorizada para gerenciar pagamentos.</p>

        <form id="admin-login-form">

          <div class="field">
            <label for="admin-email">E-mail administrativo</label>
            <input type="email" id="admin-email" value="${ADMIN_EMAIL}" required>
          </div>

          <div class="field">
            <label for="admin-password">Senha</label>
            <input type="password" id="admin-password" placeholder="Digite sua senha" required>
          </div>

          <div id="admin-login-message"></div>

          <button type="submit" id="admin-login-button" class="btn-primary">
            Entrar no sistema
          </button>

        </form>

        <a href="https://soaresluan857-8.github.io/pagamentos-/" class="back-link">← Voltar para solicitações</a>

      </section>
    </main>
  `);

  document.querySelector("#admin-login-form")
    .addEventListener("submit", fazerLoginAdmin);
}

async function fazerLoginAdmin(evento) {
  evento.preventDefault();

  const botao = document.querySelector("#admin-login-button");
  const aviso = document.querySelector("#admin-login-message");

  botao.disabled = true;
  botao.textContent = "Verificando acesso...";

  try {
    const email = document.querySelector("#admin-email").value.trim();
    const senha = document.querySelector("#admin-password").value;

    const resultado = await signInWithEmailAndPassword(auth, email, senha);

    if (!isAdmin(resultado.user)) {
      await signOut(auth);
      throw new Error("Esta conta não possui permissão administrativa.");
    }

    if (window.location.hash === "#/admin/pagos") {
      renderizarPagosAdmin();
    } else {
      renderizarPainelAdmin();
    }

  } catch (erro) {
    console.error("Erro no login:", erro);

    mensagem(
      aviso,
      erro.code ? `${erro.code}: ${erro.message}` : erro.message,
      "error"
    );

    botao.disabled = false;
    botao.textContent = "Entrar no sistema";
  }
}

// ==========================================
// PAINEL ADMINISTRATIVO
// ==========================================

function renderizarPainelAdmin() {
  if (!isAdmin()) {
    renderizarLoginAdmin();
    return;
  }

  rotaAtual = "admin";

  pararConsultas();

  filtroStatus = "Todos";
  filtroEmpresa = "Todas";
  termoPesquisa = "";

  layout(`
    <main class="page-content">

      <section class="welcome-section">
        <div>
          <span class="eyebrow">CENTRAL DE CONTROLE</span>
          <h1>Painel administrativo</h1>
          <p>Visão geral e gerenciamento das solicitações.</p>
        </div>

        <div class="topbar-actions">

          <button id="admin-open-paid" class="btn-paid" type="button">
            Pagos
          </button>

          <button id="admin-open-profile" class="btn-secondary" type="button">
            Meu perfil
          </button>

          <button id="admin-logout" class="btn-secondary" type="button">
            Encerrar sessão
          </button>

        </div>
      </section>

      <section class="stats-grid" id="admin-stats">
        <div class="stat-card"><span>Carregando indicadores...</span></div>
      </section>

      <section class="panel">

        <div class="panel-heading">
          <div>
            <span class="eyebrow">GESTÃO DE SOLICITAÇÕES</span>
            <h2>Pagamentos recebidos</h2>
            <p>Solicitações em aberto, organizadas pela data de vencimento mais próxima.</p>
          </div>
        </div>

        <div class="admin-filters">

          <div class="field">
            <label for="admin-search">Pesquisar solicitação</label>
            <input id="admin-search" placeholder="Fornecedor, documento ou solicitante...">
          </div>

          <div class="field">
            <label for="admin-status-filter">Filtrar por status</label>
            <select id="admin-status-filter">
              <option value="Todos">Todos os status</option>
              <option value="Solicitado">Solicitados</option>
              <option value="Aprovado">Aprovados</option>
              <option value="Rejeitado">Rejeitados</option>
            </select>
          </div>

          <div class="field">
            <label for="admin-company-filter">Empresa da nota</label>
            <select id="admin-company-filter">
              <option value="Todas">Todas as empresas</option>
              <option value="SOLO VIVO">SOLO VIVO</option>
              <option value="REGINALDO">REGINALDO</option>
              <option value="Não informada">Não informada</option>
            </select>
          </div>

        </div>

        <div id="admin-requests">
          <div class="pc-loading">Carregando solicitações...</div>
        </div>

      </section>

    </main>
  `);

  document.querySelector("#admin-logout")
    .addEventListener("click", sairAdmin);

  document.querySelector("#admin-open-profile")
    .addEventListener("click", abrirModalPerfilAdmin);

  document.querySelector("#admin-open-paid")
    .addEventListener("click", () => {
      window.location.hash = "/admin/pagos";
    });

  document.querySelector("#admin-search")
    .addEventListener("input", evento => {
      termoPesquisa = evento.target.value.toLowerCase();
      renderizarListaAdmin();
    });

  document.querySelector("#admin-status-filter")
    .addEventListener("change", evento => {
      filtroStatus = evento.target.value;
      renderizarListaAdmin();
    });

  document.querySelector("#admin-company-filter")
    .addEventListener("change", evento => {
      filtroEmpresa = evento.target.value;
      renderizarListaAdmin();
    });

  acompanharSolicitacoesAdmin();
}

// ==========================================
// TELA DE PAGOS
// ==========================================

function renderizarPagosAdmin() {
  if (!isAdmin()) {
    renderizarLoginAdmin();
    return;
  }

  rotaAtual = "admin-pagos";

  pararConsultas();

  filtroStatus = "Pago";
  filtroEmpresa = "Todas";
  termoPesquisa = "";

  layout(`
    <main class="page-content">

      <section class="welcome-section">

        <div>
          <span class="eyebrow">CONTROLE FINANCEIRO</span>
          <h1>Pagos</h1>
          <p>Histórico de pagamentos realizados pela empresa.</p>
        </div>

        <div class="topbar-actions">

          <button id="paid-back" class="btn-secondary" type="button">
            ← Voltar ao painel
          </button>

          <button id="paid-profile" class="btn-secondary" type="button">
            Meu perfil
          </button>

          <button id="paid-logout" class="btn-secondary" type="button">
            Encerrar sessão
          </button>

        </div>

      </section>

      <section class="stats-grid" id="paid-stats">

        <article class="stat-card">
          <span>Pagamentos realizados</span>
          <strong>Carregando...</strong>
        </article>

      </section>

      <section class="panel">

        <div class="panel-heading">
          <div>
            <span class="eyebrow">HISTÓRICO FINANCEIRO</span>
            <h2>Pagamentos realizados</h2>
            <p>Os pagamentos mais recentes aparecem primeiro.</p>
          </div>
        </div>

        <div class="admin-filters">

          <div class="field">
            <label for="paid-search">Pesquisar pagamento</label>
            <input
              id="paid-search"
              placeholder="Fornecedor, documento ou solicitante..."
            >
          </div>

          <div class="field">
            <label for="paid-company-filter">Empresa da nota</label>
            <select id="paid-company-filter">
              <option value="Todas">Todas as empresas</option>
              <option value="SOLO VIVO">SOLO VIVO</option>
              <option value="REGINALDO">REGINALDO</option>
              <option value="Não informada">Não informada</option>
            </select>
          </div>

        </div>

        <div id="admin-requests">
          <div class="pc-loading">Carregando pagamentos...</div>
        </div>

      </section>

    </main>
  `);

  document.querySelector("#paid-back")
    .addEventListener("click", () => {
      window.location.hash = "/admin";
    });

  document.querySelector("#paid-profile")
    .addEventListener("click", abrirModalPerfilAdmin);

  document.querySelector("#paid-logout")
    .addEventListener("click", sairAdmin);

  document.querySelector("#paid-search")
    .addEventListener("input", evento => {
      termoPesquisa = evento.target.value.toLowerCase();
      renderizarListaAdmin();
    });

  document.querySelector("#paid-company-filter")
    .addEventListener("change", evento => {
      filtroEmpresa = evento.target.value;
      renderizarListaAdmin();
    });

  acompanharSolicitacoesAdmin();
}

// ==========================================
// CONSULTA ADMINISTRATIVA
// ==========================================

function acompanharSolicitacoesAdmin() {
  const usuario = auth.currentUser;

  if (!isAdmin(usuario)) {
    renderizarLoginAdmin();
    return;
  }

  const consulta = query(
    collection(db, "solicitacoes"),
    orderBy("criadoEm", "desc")
  );

  cancelarSolicitacoes = onSnapshot(
    consulta,

    snapshot => {
      todasSolicitacoes = snapshot.docs.map(documento => ({
        id: documento.id,
        ...documento.data()
      }));

      atualizarEstatisticas();
      atualizarEstatisticasPagos();
      renderizarListaAdmin();
    },

    erro => {
      console.error("Erro administrativo:", erro);

      const container = document.querySelector("#admin-requests");

      if (container) {
        container.innerHTML = `
          <div class="pc-message error">
            <strong>Erro ao consultar solicitações</strong>
            <p>Código: ${escapar(erro.code || "desconhecido")}</p>
            <p>${escapar(erro.message)}</p>
          </div>
        `;
      }
    }
  );
}

// ==========================================
// INDICADORES ADMINISTRATIVOS
// ==========================================

function atualizarEstatisticas() {
  const total = todasSolicitacoes.length;

  const solicitados = todasSolicitacoes.filter(item => item.status === "Solicitado");
  const aprovados = todasSolicitacoes.filter(item => item.status === "Aprovado");
  const rejeitados = todasSolicitacoes.filter(item => item.status === "Rejeitado");
  const pagos = todasSolicitacoes.filter(item => item.status === "Pago");

  const soloVivo = todasSolicitacoes.filter(item => item.empresaNota === "SOLO VIVO");
  const reginaldo = todasSolicitacoes.filter(item => item.empresaNota === "REGINALDO");

  const somar = lista => lista.reduce(
    (acumulado, item) => acumulado + Number(item.valor || 0),
    0
  );

  const container = document.querySelector("#admin-stats");

  if (!container) return;

  container.innerHTML = `
    <article class="stat-card">
      <span>Total de solicitações</span>
      <strong>${total}</strong>
      <small>Todos os lançamentos</small>
    </article>

    <article class="stat-card">
      <span>Aguardando análise</span>
      <strong>${solicitados.length}</strong>
      <small>${dinheiro(somar(solicitados))}</small>
    </article>

    <article class="stat-card">
      <span>Aprovados</span>
      <strong>${aprovados.length}</strong>
      <small>${dinheiro(somar(aprovados))}</small>
    </article>

    <article class="stat-card">
      <span>Pagamentos realizados</span>
      <strong>${pagos.length}</strong>
      <small>${dinheiro(somar(pagos))}</small>
    </article>

    <article class="stat-card">
      <span>Rejeitados</span>
      <strong>${rejeitados.length}</strong>
      <small>${dinheiro(somar(rejeitados))}</small>
    </article>

    <article class="stat-card">
      <span>Volume solicitado</span>
      <strong>${dinheiro(somar(todasSolicitacoes))}</strong>
      <small>Valor total dos lançamentos</small>
    </article>

    <article class="stat-card">
      <span>Empresa SOLO VIVO</span>
      <strong>${soloVivo.length}</strong>
      <small>${dinheiro(somar(soloVivo))}</small>
    </article>

    <article class="stat-card">
      <span>Empresa REGINALDO</span>
      <strong>${reginaldo.length}</strong>
      <small>${dinheiro(somar(reginaldo))}</small>
    </article>
  `;
}

// ==========================================
// INDICADORES DA TELA DE PAGOS
// ==========================================

function atualizarEstatisticasPagos() {
  const container = document.querySelector("#paid-stats");

  if (!container) return;

  const pagos = todasSolicitacoes.filter(
    item => item.status === "Pago"
  );

  const total = pagos.reduce(
    (acumulado, item) => acumulado + Number(item.valor || 0),
    0
  );

  const soloVivo = pagos.filter(
    item => item.empresaNota === "SOLO VIVO"
  );

  const reginaldo = pagos.filter(
    item => item.empresaNota === "REGINALDO"
  );

  container.innerHTML = `
    <article class="stat-card">
      <span>Quantidade de pagamentos</span>
      <strong>${pagos.length}</strong>
      <small>Pagamentos confirmados</small>
    </article>

    <article class="stat-card">
      <span>Valor total pago</span>
      <strong>${dinheiro(total)}</strong>
      <small>Total dos pagamentos realizados</small>
    </article>

    <article class="stat-card">
      <span>SOLO VIVO</span>
      <strong>${soloVivo.length}</strong>
      <small>${dinheiro(soloVivo.reduce((s, i) => s + Number(i.valor || 0), 0))}</small>
    </article>

    <article class="stat-card">
      <span>REGINALDO</span>
      <strong>${reginaldo.length}</strong>
      <small>${dinheiro(reginaldo.reduce((s, i) => s + Number(i.valor || 0), 0))}</small>
    </article>
  `;
}

// ==========================================
// LISTA ADMINISTRATIVA
// ==========================================

function renderizarListaAdmin() {
  const container = document.querySelector("#admin-requests");

  if (!container) return;

  let registros = [...todasSolicitacoes];

  // ==========================================
  // ABA PAGOS
  // Mostra somente solicitações com status Pago
  // ==========================================

  if (rotaAtual === "admin-pagos") {
    registros = registros.filter(item => item.status === "Pago");

    // Pagamentos mais recentes primeiro.
    registros.sort((a, b) => {
      return obterTempo(obterDataPagamento(b))
        - obterTempo(obterDataPagamento(a));
    });

  } else {
    // ==========================================
    // TELA PRINCIPAL
    // Nunca mostra solicitações com status Pago
    // ==========================================

    registros = registros.filter(item => item.status !== "Pago");

    // Vencimentos mais próximos aparecem primeiro.
    registros.sort((a, b) => {
      const dataA = obterTempo(a.dataPagamento);
      const dataB = obterTempo(b.dataPagamento);

      // Registros sem vencimento ficam no final.
      if (!dataA && !dataB) {
        return obterTempo(b.criadoEm) - obterTempo(a.criadoEm);
      }

      if (!dataA) return 1;
      if (!dataB) return -1;

      return dataA - dataB;
    });

    if (filtroStatus !== "Todos") {
      registros = registros.filter(
        item => item.status === filtroStatus
      );
    }
  }

  // ==========================================
  // FILTRO POR EMPRESA
  // ==========================================

  if (filtroEmpresa === "Não informada") {
    registros = registros.filter(item => !item.empresaNota);

  } else if (filtroEmpresa !== "Todas") {
    registros = registros.filter(
      item => item.empresaNota === filtroEmpresa
    );
  }

  // ==========================================
  // PESQUISA
  // ==========================================

  if (termoPesquisa) {
    registros = registros.filter(item => {
      const texto = [
        item.fornecedor,
        item.documento,
        item.solicitante,
        item.motivo,
        item.status,
        item.empresaNota
      ].join(" ").toLowerCase();

      return texto.includes(termoPesquisa);
    });
  }

  // ==========================================
  // LISTA VAZIA
  // ==========================================

  if (!registros.length) {
    container.innerHTML = `
      <div class="pc-empty">
        <strong>
          ${rotaAtual === "admin-pagos"
            ? "Nenhum pagamento realizado encontrado"
            : "Nenhuma solicitação encontrada"}
        </strong>
        <p>Altere os filtros ou aguarde novos lançamentos.</p>
      </div>
    `;
    return;
  }

  // ==========================================
  // DATA ATUAL
  // ==========================================

  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);

  // ==========================================
  // MONTAGEM DOS CARDS
  // ==========================================

  container.innerHTML = registros.map(item => {
    const vencimento = obterTempo(item.dataPagamento);

    let situacaoVencimento = "SEM DATA DE VENCIMENTO";
    let corVencimento = "#64748b";
    let fundoVencimento = "rgba(100,116,139,.12)";
    let iconeVencimento = "📅";

    if (vencimento) {
      const dataVencimento = new Date(vencimento);
      dataVencimento.setHours(0, 0, 0, 0);

      const diferenca = Math.round(
        (dataVencimento.getTime() - hoje.getTime()) /
        (1000 * 60 * 60 * 24)
      );

      if (item.status === "Pago") {
        situacaoVencimento = "PAGAMENTO REALIZADO";
        corVencimento = "#16a34a";
        fundoVencimento = "rgba(22,163,74,.12)";
        iconeVencimento = "✓";

      } else if (diferenca < 0) {
        situacaoVencimento = "PAGAMENTO VENCIDO";
        corVencimento = "#dc2626";
        fundoVencimento = "rgba(220,38,38,.12)";
        iconeVencimento = "⚠️";

      } else if (diferenca === 0) {
        situacaoVencimento = "VENCE HOJE";
        corVencimento = "#d97706";
        fundoVencimento = "rgba(217,119,6,.13)";
        iconeVencimento = "⏰";

      } else if (diferenca <= 7) {
        situacaoVencimento = `VENCE EM ${diferenca} DIA(S)`;
        corVencimento = "#2563eb";
        fundoVencimento = "rgba(37,99,235,.12)";
        iconeVencimento = "📅";

      } else {
        situacaoVencimento = "PRÓXIMO VENCIMENTO";
        corVencimento = "#64748b";
        fundoVencimento = "rgba(100,116,139,.12)";
        iconeVencimento = "📅";
      }
    }

    return `
      <article class="pc-request admin-request"
        style="
          margin-bottom:18px;
          border-radius:14px;
          border:1px solid var(--border-color, rgba(148,163,184,.2));
          overflow:hidden;
        ">

        <div style="
          display:flex;
          justify-content:space-between;
          align-items:center;
          flex-wrap:wrap;
          gap:12px;
          padding:16px 18px;
        ">

          <div>
            <h3 style="margin:0 0 6px;font-size:19px;">
              ${escapar(item.fornecedor)}
            </h3>

            <span class="secure-note">
              Solicitante: ${escapar(item.solicitante)}
            </span>
          </div>

          ${statusBadge(item.status)}

        </div>

        <div style="
          display:flex;
          align-items:center;
          justify-content:space-between;
          flex-wrap:wrap;
          gap:15px;
          margin:0 18px 18px;
          padding:15px;
          border-radius:10px;
          background:${fundoVencimento};
          border-left:4px solid ${corVencimento};
        ">

          <div>
            <small style="
              display:block;
              font-size:11px;
              font-weight:800;
              letter-spacing:.7px;
              color:${corVencimento};
              margin-bottom:5px;
            ">
              ${iconeVencimento} ${situacaoVencimento}
            </small>

            <strong style="
              display:block;
              font-size:23px;
              color:${corVencimento};
            ">
              ${dataFormatada(item.dataPagamento)}
            </strong>
          </div>

          <div style="text-align:right;">
            <small style="display:block;margin-bottom:5px;">
              VALOR DO PAGAMENTO
            </small>

            <strong style="font-size:22px;">
              ${dinheiro(item.valor)}
            </strong>
          </div>

        </div>

        <div class="pc-request-grid" style="padding:0 18px 16px;">
          <div>
            <small>Tem nota fiscal?</small>
            <strong>${escapar(item.temNota || (item.empresaNota ? "Sim" : "Não informado"))}</strong>
          </div>


          <div>
            <small>Empresa da nota</small>
            <strong>${escapar(item.empresaNota || "Não informada")}</strong>
          </div>

          <div>
            <small>Documento</small>
            ${escapar(item.documento || "Não informado")}
          </div>

          <div>
            <small>Forma de pagamento</small>
            ${escapar(item.formaPagamento || "Não informada")}
          </div>

          <div>
            <small>Data de lançamento</small>
            ${dataHora(item.criadoEm)}
          </div>

          ${item.status === "Pago" ? `
            <div>
              <small>Confirmado como pago em</small>
              ${dataHora(item.pagoEm || item.atualizadoEm)}
            </div>
          ` : ""}

        </div>

        <details class="pc-detail" style="margin:0 18px 16px;">
          <summary>Ver todos os dados</summary>

          <p><strong>Fornecedor:</strong> ${escapar(item.fornecedor)}</p>
          <p><strong>Tem nota fiscal?:</strong> ${escapar(item.temNota || (item.empresaNota ? "Sim" : "Não informado"))}</p>
          <p><strong>CPF/CNPJ:</strong> ${escapar(item.documento || "Não informado")}</p>
          <p><strong>NOTA:</strong> ${escapar(item.empresaNota || "Não informada")}</p>
          <p><strong>Dados de pagamento:</strong> ${escapar(item.dadosPagamento || "Não informado")}</p>
          <p><strong>Solicitante:</strong> ${escapar(item.solicitante)}</p>
          <p><strong>Justificativa:</strong> ${escapar(item.motivo)}</p>

          ${item.observacaoAdmin ? `
            <p><strong>Observação administrativa:</strong> ${escapar(item.observacaoAdmin)}</p>
          ` : ""}

          ${item.atualizadoPor ? `
            <p><strong>Última atualização por:</strong> ${escapar(item.atualizadoPor)}</p>
          ` : ""}

          ${item.aprovadoEm ? `
            <p><strong>Aprovado em:</strong> ${dataHora(item.aprovadoEm)}</p>
          ` : ""}

          ${item.rejeitadoEm ? `
            <p><strong>Rejeitado em:</strong> ${dataHora(item.rejeitadoEm)}</p>
          ` : ""}

          ${item.pagoEm ? `
            <p><strong>Pago em:</strong> ${dataHora(item.pagoEm)}</p>
          ` : ""}

        </details>

        <div class="admin-actions" style="padding:0 18px 18px;">

          <button
            class="btn-secondary"
            data-action="edit"
            data-id="${escapar(item.id)}"
            type="button"
          >
            Editar informações
          </button>

          ${item.status === "Solicitado" ? `
            <button
              class="btn-approve"
              data-action="approve"
              data-id="${escapar(item.id)}"
              type="button"
            >
              Aprovar
            </button>

            <button
              class="btn-reject"
              data-action="reject"
              data-id="${escapar(item.id)}"
              type="button"
            >
              Rejeitar
            </button>
          ` : ""}

          ${item.status === "Aprovado" ? `
            <button
              class="btn-paid"
              data-action="paid"
              data-id="${escapar(item.id)}"
              type="button"
            >
              Confirmar pagamento
            </button>
          ` : ""}

          ${rotaAtual === "admin-pagos" ? `
            <button
              class="btn-secondary"
              data-action="change-status"
              data-id="${escapar(item.id)}"
              type="button"
            >
              Alterar status
            </button>
          ` : ""}

          <button
            class="btn-delete"
            data-action="delete"
            data-id="${escapar(item.id)}"
            type="button"
          >
            Excluir
          </button>

        </div>

      </article>
    `;
  }).join("");

  // ==========================================
  // AÇÕES DOS BOTÕES
  // ==========================================

  container.querySelectorAll("[data-action]").forEach(botao => {
    botao.addEventListener("click", () => {
      const acao = botao.dataset.action;
      const id = botao.dataset.id;

      if (acao === "delete") {
        excluirSolicitacao(id);

      } else if (acao === "edit") {
        abrirEdicaoSolicitacao(id);

      } else {
        alterarStatus(id, acao);
      }
    });
  });
}

// ==========================================
// EDIÇÃO DE SOLICITAÇÕES
// ==========================================

function abrirEdicaoSolicitacao(id) {
  if (!isAdmin()) {
    alert("Acesso administrativo não autorizado.");
    return;
  }

  const item = todasSolicitacoes.find(registro => registro.id === id);

  if (!item) {
    alert("Solicitação não encontrada.");
    return;
  }

  document.querySelector("#edit-request-modal")?.remove();

  const modal = document.createElement("div");
  modal.id = "edit-request-modal";

  modal.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.72);display:flex;align-items:flex-start;justify-content:center;padding:24px 12px;overflow:auto;";

  modal.innerHTML = `
    <section class="panel" style="width:min(900px,100%);margin:auto;max-height:none;">

      <div class="panel-heading">
        <div>
          <span class="eyebrow">EDIÇÃO ADMINISTRATIVA</span>
          <h2>Editar solicitação</h2>
          <p>Altere os dados e salve para atualizar o lançamento.</p>
        </div>

        <button type="button" id="close-edit-request" class="btn-secondary">
          Fechar
        </button>
      </div>

      <form id="edit-request-form">

        <div class="form-grid">

          <div class="field">
            <label for="edit-fornecedor">Nome *</label>
            <input id="edit-fornecedor" name="fornecedor" required value="${escapar(item.fornecedor)}">
          </div>

          <div class="field">
            <label for="edit-documento">CPF / CNPJ *</label>
            <input id="edit-documento" name="documento" required value="${escapar(item.documento || "")}">
          </div>

          <div class="field">
            <label for="edit-valor">Valor *</label>
            <input id="edit-valor" name="valor" type="number" min="0.01" step="0.01" required value="${Number(item.valor || 0)}">
          </div>

          <div class="field">
            <label for="edit-dataPagamento">Data do pagamento *</label>
            <input id="edit-dataPagamento" name="dataPagamento" type="date" required value="${escapar(item.dataPagamento || "")}">
          </div>

          <div class="field">
            <label for="edit-formaPagamento">Forma de pagamento *</label>
            <select id="edit-formaPagamento" name="formaPagamento" required>
              ${["PIX", "Transferência", "Boleto", "Dinheiro", "Cartão", "Outro"].map(v => `<option value="${v}" ${item.formaPagamento === v ? "selected" : ""}>${v}</option>`).join("")}
            </select>
          </div>

          <div class="field">
            <label for="edit-temNota">Tem nota fiscal? *</label>
            <select id="edit-temNota" name="temNota" required>
              <option value="Sim" ${(item.temNota || (item.empresaNota ? "Sim" : "Não")) === "Sim" ? "selected" : ""}>Sim</option>
              <option value="Não" ${(item.temNota || (item.empresaNota ? "Sim" : "Não")) === "Não" ? "selected" : ""}>Não</option>
            </select>
          </div>

          <div class="field">
            <label for="edit-empresaNota">NOTA (opcional)</label>
            <select id="edit-empresaNota" name="empresaNota">
              <option value="">Selecione (opcional)</option>
              <option value="SOLO VIVO" ${item.empresaNota === "SOLO VIVO" ? "selected" : ""}>SOLO VIVO</option>
              <option value="REGINALDO" ${item.empresaNota === "REGINALDO" ? "selected" : ""}>REGINALDO</option>
            </select>
          </div>

          <div class="field span-2">
            <label for="edit-dadosPagamento">Dados para pagamento</label>
            <textarea id="edit-dadosPagamento" name="dadosPagamento" rows="3">${escapar(item.dadosPagamento || "")}</textarea>
          </div>

          <div class="field span-2">
            <label for="edit-solicitante">Solicitante *</label>
            <input id="edit-solicitante" name="solicitante" required value="${escapar(item.solicitante || "")}">
          </div>

          <div class="field span-2">
            <label for="edit-motivo">Justificativa *</label>
            <textarea id="edit-motivo" name="motivo" rows="4" required>${escapar(item.motivo || "")}</textarea>
          </div>

          <div class="field span-2">
            <label for="edit-observacaoAdmin">Observação administrativa</label>
            <textarea id="edit-observacaoAdmin" name="observacaoAdmin" rows="3">${escapar(item.observacaoAdmin || "")}</textarea>
          </div>

        </div>

        <div id="edit-request-message"></div>

        <div class="form-actions">
          <button type="submit" id="save-edit-request" class="btn-primary">
            Salvar alterações
          </button>
        </div>

      </form>
    </section>
  `;

  document.body.appendChild(modal);

  const fechar = () => modal.remove();

  modal.querySelector("#close-edit-request")
    .addEventListener("click", fechar);

  modal.addEventListener("click", evento => {
    if (evento.target === modal) fechar();
  });

  modal.querySelector("#edit-request-form")
    .addEventListener("submit", async evento => {
      evento.preventDefault();

      if (!isAdmin()) {
        alert("Acesso administrativo não autorizado.");
        fechar();
        return;
      }

      const form = evento.currentTarget;
      const dados = new FormData(form);
      const valor = Number(dados.get("valor"));

      const botao = modal.querySelector("#save-edit-request");
      const aviso = modal.querySelector("#edit-request-message");

      if (!Number.isFinite(valor) || valor <= 0) {
        mensagem(aviso, "Informe um valor maior que zero.", "error");
        return;
      }

      botao.disabled = true;
      botao.textContent = "Salvando...";

      try {
        await updateDoc(doc(db, "solicitacoes", id), {
          fornecedor: String(dados.get("fornecedor") || "").trim(),
          documento: String(dados.get("documento") || "").trim(),
          valor,
          dataPagamento: String(dados.get("dataPagamento") || ""),
          temNota: String(dados.get("temNota") || ""),
          formaPagamento: String(dados.get("formaPagamento") || ""),
          empresaNota: String(dados.get("empresaNota") || ""),
          dadosPagamento: String(dados.get("dadosPagamento") || "").trim(),
          solicitante: String(dados.get("solicitante") || "").trim(),
          motivo: String(dados.get("motivo") || "").trim(),
          observacaoAdmin: String(dados.get("observacaoAdmin") || "").trim(),
          atualizadoEm: serverTimestamp(),
          atualizadoPor: auth.currentUser?.email || "Administrador"
        });

        alert("Solicitação atualizada com sucesso.");
        fechar();

      } catch (erro) {
        console.error("Erro ao editar solicitação:", erro);

        mensagem(
          aviso,
          `Falha ao salvar: ${erro.code || erro.message}`,
          "error"
        );

        botao.disabled = false;
        botao.textContent = "Salvar alterações";
      }
    });
}

// ==========================================
// PERFIL DO ADMINISTRADOR
// ==========================================

function abrirModalPerfilAdmin() {
  if (!isAdmin()) {
    alert("Acesso administrativo não autorizado.");
    return;
  }

  document.querySelector("#admin-profile-modal")?.remove();

  const usuario = auth.currentUser;
  const modal = document.createElement("div");

  modal.id = "admin-profile-modal";

  modal.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.72);display:flex;align-items:flex-start;justify-content:center;padding:24px 12px;overflow:auto;";

  modal.innerHTML = `
    <section class="panel" style="width:min(900px,100%);margin:auto;max-height:none;">

      <div class="panel-heading">
        <div>
          <span class="eyebrow">CONTA ADMINISTRATIVA</span>
          <h2>Meu perfil</h2>
          <p>Atualize seu nome, e-mail de acesso ou senha.</p>
        </div>

        <button id="close-admin-profile" class="btn-secondary" type="button">
          Fechar
        </button>
      </div>

      <form id="admin-profile-form">

        <div class="form-grid">

          <div class="field">
            <label for="profile-name">Nome</label>
            <input id="profile-name" name="name" value="${escapar(usuario?.displayName || "")}" placeholder="Nome do administrador">
          </div>

          <div class="field">
            <label for="profile-current-email">E-mail atual</label>
            <input id="profile-current-email" value="${escapar(usuario?.email || "")}" readonly>
          </div>

          <div class="field">
            <label for="profile-new-email">Novo e-mail (opcional)</label>
            <input id="profile-new-email" name="newEmail" type="email" placeholder="novo@email.com">
          </div>

          <div class="field">
            <label for="profile-current-password">Senha atual</label>
            <input id="profile-current-password" name="currentPassword" type="password" autocomplete="current-password" placeholder="Necessária para trocar e-mail/senha">
          </div>

          <div class="field">
            <label for="profile-new-password">Nova senha (opcional)</label>
            <input id="profile-new-password" name="newPassword" type="password" autocomplete="new-password" minlength="6" placeholder="Mínimo de 6 caracteres">
          </div>

        </div>

        <p class="secure-note">
          Para alterar e-mail ou senha, informe a senha atual.
          Para alterar somente o nome, deixe os campos de senha e novo e-mail vazios.
        </p>

        <div id="admin-profile-message"></div>

        <div class="form-actions">
          <button type="submit" id="admin-profile-save" class="btn-primary">
            Salvar perfil
          </button>
        </div>

      </form>
    </section>
  `;

  document.body.appendChild(modal);

  modal.querySelector("#close-admin-profile")
    .addEventListener("click", () => modal.remove());

  modal.addEventListener("click", evento => {
    if (evento.target === modal) modal.remove();
  });

  modal.querySelector("#admin-profile-form")
    .addEventListener("submit", salvarPerfilAdmin);
}

async function salvarPerfilAdmin(evento) {
  evento.preventDefault();

  const usuario = auth.currentUser;
  const aviso = document.querySelector("#admin-profile-message");
  const botao = document.querySelector("#admin-profile-save");

  if (!isAdmin(usuario)) {
    mensagem(aviso, "Acesso administrativo não autorizado.", "error");
    return;
  }

  const nome = document.querySelector("#profile-name").value.trim();
  const novoEmail = document.querySelector("#profile-new-email").value.trim();
  const senhaAtual = document.querySelector("#profile-current-password").value;
  const novaSenha = document.querySelector("#profile-new-password").value;

  const precisaReautenticar = Boolean(novoEmail || novaSenha);

  if (novaSenha && novaSenha.length < 6) {
    mensagem(aviso, "A nova senha deve ter pelo menos 6 caracteres.", "error");
    return;
  }

  if (precisaReautenticar && !senhaAtual) {
    mensagem(aviso, "Informe sua senha atual para alterar e-mail ou senha.", "error");
    return;
  }

  botao.disabled = true;
  botao.textContent = "Salvando...";

  try {
    if (precisaReautenticar) {
      const credencial = EmailAuthProvider.credential(
        usuario.email,
        senhaAtual
      );

      await reauthenticateWithCredential(usuario, credencial);
    }

    if (nome !== (usuario.displayName || "")) {
      await updateProfile(usuario, {
        displayName: nome
      });
    }

    if (novoEmail && novoEmail !== usuario.email) {
      await updateEmail(usuario, novoEmail);
    }

    if (novaSenha) {
      await updatePassword(usuario, novaSenha);
    }

    mensagem(aviso, "Perfil atualizado com sucesso.", "success");

    document.querySelector("#profile-current-email").value = usuario.email || "";
    document.querySelector("#profile-new-email").value = "";
    document.querySelector("#profile-current-password").value = "";
    document.querySelector("#profile-new-password").value = "";

    setTimeout(() => {
      document.querySelector("#admin-profile-modal")?.remove();
    }, 900);

  } catch (erro) {
    console.error("Erro ao atualizar perfil:", erro);

    const explicacao = erro.code === "auth/requires-recent-login"
      ? "Por segurança, entre novamente e repita a alteração."
      : `${erro.code || "Erro"}: ${erro.message}`;

    mensagem(aviso, explicacao, "error");

  } finally {
    botao.disabled = false;
    botao.textContent = "Salvar perfil";
  }
}

// ==========================================
// EXCLUIR SOLICITAÇÃO
// ==========================================

async function excluirSolicitacao(id) {
  const usuario = auth.currentUser;

  if (!isAdmin(usuario)) {
    alert("Acesso administrativo não autorizado.");
    return;
  }

  const solicitacao = todasSolicitacoes.find(item => item.id === id);

  if (!solicitacao) {
    alert("Solicitação não encontrada.");
    return;
  }

  const confirmar = confirm(
    `ATENÇÃO: você está prestes a excluir definitivamente esta solicitação.\n\n` +
    `Fornecedor: ${solicitacao.fornecedor}\n` +
    `Empresa: ${solicitacao.empresaNota || "Não informada"}\n` +
    `Solicitante: ${solicitacao.solicitante}\n` +
    `Valor: ${dinheiro(solicitacao.valor)}\n` +
    `Status: ${solicitacao.status}\n\n` +
    `Essa operação não poderá ser desfeita.\n\nDeseja realmente excluir?`
  );

  if (!confirmar) return;

  try {
    await deleteDoc(doc(db, "solicitacoes", id));

    alert("Solicitação excluída com sucesso.");

  } catch (erro) {
    console.error("Erro ao excluir solicitação:", erro);

    alert(
      `Falha ao excluir solicitação.\n` +
      `Código: ${erro.code || "desconhecido"}\n${erro.message}`
    );
  }
}

// ==========================================
// APROVAR / REJEITAR / PAGAR / ALTERAR STATUS
// ==========================================

async function alterarStatus(id, acao) {
  const usuario = auth.currentUser;

  if (!isAdmin(usuario)) {
    alert("Acesso administrativo não autorizado.");
    return;
  }

  const acoes = {
    approve: {
      status: "Aprovado",
      campoData: "aprovadoEm"
    },

    reject: {
      status: "Rejeitado",
      campoData: "rejeitadoEm"
    },

    paid: {
      status: "Pago",
      campoData: "pagoEm"
    }
  };

  let configuracao = acoes[acao];

  if (acao === "change-status") {
    const item = todasSolicitacoes.find(registro => registro.id === id);

    if (!item) {
      alert("Solicitação não encontrada.");
      return;
    }

    const escolha = prompt(
      `ALTERAR STATUS DO PAGAMENTO\n\n` +
      `Fornecedor: ${item.fornecedor}\n` +
      `Status atual: ${item.status}\n\n` +
      `Digite o número do novo status:\n\n` +
      `1 - Solicitado\n` +
      `2 - Aprovado\n` +
      `3 - Rejeitado\n` +
      `4 - Pago`
    );

    if (escolha === null) return;

    const opcoes = {
      "1": {
        status: "Solicitado"
      },
      "2": {
        status: "Aprovado",
        campoData: "aprovadoEm"
      },
      "3": {
        status: "Rejeitado",
        campoData: "rejeitadoEm"
      },
      "4": {
        status: "Pago",
        campoData: "pagoEm"
      }
    };

    configuracao = opcoes[escolha.trim()];

    if (!configuracao) {
      alert("Opção inválida. Nenhuma alteração foi realizada.");
      return;
    }

    if (configuracao.status === item.status) {
      alert("O pagamento já está com esse status.");
      return;
    }
  }

  if (!configuracao) return;

  const observacao = prompt(
    `Observação para a alteração: ${configuracao.status}\n\nSe não houver observação, deixe em branco.`
  );

  if (observacao === null) return;

  try {
    const atualizacao = {
      status: configuracao.status,
      atualizadoEm: serverTimestamp(),
      atualizadoPor: usuario.email || "Administrador",
      observacaoAdmin: observacao.trim()
    };

    if (configuracao.campoData) {
      atualizacao[configuracao.campoData] = serverTimestamp();
    }

    await updateDoc(doc(db, "solicitacoes", id), atualizacao);

    alert(`Status alterado para ${configuracao.status} com sucesso.`);

  } catch (erro) {
    console.error("Erro ao atualizar:", erro);

    alert(
      `Falha ao atualizar solicitação.\nCódigo: ${erro.code || "desconhecido"}\n${erro.message}`
    );
  }
}

// ==========================================
// SAIR DO ADMINISTRADOR
// ==========================================

async function sairAdmin() {
  pararConsultas();

  todasSolicitacoes = [];

  await signOut(auth);

  renderizarLoginAdmin();
}

// ==========================================
// INICIALIZAÇÃO
// ==========================================

function iniciarAplicacao() {
  const rota = window.location.hash;

  if (cancelarObservadorAdmin) {
    cancelarObservadorAdmin();
    cancelarObservadorAdmin = null;
  }

  if (rota === "#/admin" || rota === "#/admin/pagos") {
    layout(`
      <main class="page-content">
        <div class="pc-loading">
          Verificando autenticação administrativa...
        </div>
      </main>
    `);

    cancelarObservadorAdmin = onAuthStateChanged(auth, usuario => {
      if (isAdmin(usuario)) {
        if (rota === "#/admin/pagos") {
          if (rotaAtual !== "admin-pagos") {
            renderizarPagosAdmin();
          }
        } else {
          if (rotaAtual !== "admin") {
            renderizarPainelAdmin();
          }
        }
      } else {
        if (rotaAtual !== "admin-login") {
          renderizarLoginAdmin();
        }
      }
    });

    return;
  }

  renderizarLancamento();
}

iniciarAplicacao();
window.addEventListener("hashchange", iniciarAplicacao);