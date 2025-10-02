// =========================================================
// === 1. CONFIGURAÇÃO DE BASE E IMPORTAÇÕES (FIREBASE) ===
// =========================================================

// Importações do Firebase SDK
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.3.0/firebase-app.js";
import { getFirestore, collection, query, getDocs, doc, getDoc, setLogLevel, setDoc, deleteDoc, runTransaction } from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";

// CONFIGURAÇÃO DO FIREBASE (dados-j)
const firebaseConfig = {
    apiKey: "AIzaSyB8Elu9qLjbQ1_11V3ycEDHYfVJKolUJCM",
    authDomain: "dados-j.firebaseapp.com",
    projectId: "dados-j",
    storageBucket: "dados-j.firebasestorage.app",
    messagingSenderId: "1046481731139",
    appId: "1:1046481731139:web:6ea82727ffdd542338def6",
    measurementId: "G-C4ZCLTDXFR"
};

// Inicializa o Firebase
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
setLogLevel('error');

// VARIÁVEIS GLOBAIS
window.__app_id = 'dados-j';
const STORAGE_KEY = 'eejam-interclasse_backup';
const REFRESH_INTERVAL = 15000; // 15 segundos
const ADMIN_PASSWORD = 'jogos33jam'; // SENHA DO PAINEL ADMIN

// LISTA DE TIMES (Centralizada)
const TEAMS = {
    'futsal-f1-masc': ['6º Ano A', '6º Ano B', '7º Ano A', '7º Ano B'],
    'futsal-f2-masc': ['8º Ano A', '8º Ano B', '9º Ano A', '9º Ano B'],
    'futsal-fem': ['Feminino A F', 'Feminino B F'],
    'futsal-medio-masc': ['1º Ano EMTI', '2º Ano A', '2º Ano EMTI', '3º Ano EMTI'],
    'futsal-medio-fem': ['9º Ano B Fem', 'Médio Time A', 'Médio Time B'],
    'basquete-funda': ['Basquete F. A', 'Basquete F. B'],
    'basquete-medio': ['Basquete M. A', 'Basquete M. B'],
    'volei-masc': ['Vôlei Masc. A', 'Vôlei Masc. B'],
    'volei-fem': ['Vôlei Fem. A', 'Vôlei Fem. B']
};

const CATEGORY_MAP = {
    'futsal-f1-masc': 'Futsal', 'futsal-f2-masc': 'Futsal', 'futsal-fem': 'Futsal',
    'futsal-medio-masc': 'Futsal', 'futsal-medio-fem': 'Futsal',
    'basquete-funda': 'Basquete', 'basquete-medio': 'Basquete',
    'volei-masc': 'Vôlei', 'volei-fem': 'Vôlei'
};

// ESTADO GLOBAL DA APLICAÇÃO
let appState = {
    tableData: {},
    matchHistory: [],
    newsData: { noticias: [], avisos: [] },
    lastUpdate: null,
    isLoggedIn: false
};

// =========================================================
// === 2. FUNÇÕES DE UTILIDADE E ARMAZENAMENTO =============
// =========================================================

function generateUniqueId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
}

function getCurrentTimestamp() {
    return new Date().toLocaleString('pt-BR');
}

// Funções de Alerta para o Painel Admin
function showSuccessAlert(message) {
    const alert = document.getElementById('success-alert');
    if (alert) {
        alert.textContent = message;
        alert.className = 'alert success-alert show';
        setTimeout(() => { alert.classList.remove('show'); }, 5000);
    }
}

function showErrorAlert(message) {
    const alert = document.getElementById('error-alert');
    if (alert) {
        alert.textContent = message;
        alert.className = 'alert error-alert show';
        setTimeout(() => { alert.classList.remove('show'); }, 5000);
    }
}

async function updateStatusTimestamp() {
    const appId = window.__app_id;
    const statusDocRef = doc(db, `artifacts/${appId}/public/data/status`, "status-geral");

    const now = new Date();
    const formattedTime = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const formattedDate = now.toLocaleDateString('pt-BR');
    const timestampString = `${formattedDate} às ${formattedTime}`;

    try {
        await setDoc(statusDocRef, { lastUpdate: timestampString }, { merge: true });
        appState.lastUpdate = timestampString; // Atualiza o estado local
    } catch (e) {
        console.error("Erro ao atualizar timestamp do status:", e);
    }
}

// =========================================================
// === 3. LÓGICA DE DADOS FIRESTORE (LEITURA) ==============
// =========================================================

async function loadPublicData() {
    const appId = window.__app_id;
    const matchHistoryCollection = collection(db, `artifacts/${appId}/public/data/matchHistory`);
    const statusDocRef = doc(db, `artifacts/${appId}/public/data/status`, "status-geral");
    const newsDocRef = doc(db, `artifacts/${appId}/public/data/newsData`, "comunicados");

    try {
        // 1. Leitura do Histórico de Partidas
        const matchSnapshot = await getDocs(query(matchHistoryCollection));
        appState.matchHistory = matchSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

        // 2. Leitura do Status (Timestamp)
        const statusDoc = await getDoc(statusDocRef);
        if (statusDoc.exists()) {
            appState.lastUpdate = statusDoc.data().lastUpdate || null;
        }

        // 3. Leitura das Notícias
        const newsDoc = await getDoc(newsDocRef);
        if (newsDoc.exists()) {
            appState.newsData = newsDoc.data().newsData || { noticias: [], avisos: [] };
        }

        // Salva tudo no Local Storage como fallback
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            matchHistory: appState.matchHistory,
            newsData: appState.newsData,
            lastUpdate: appState.lastUpdate
        }));

    } catch (e) {
        console.error('Falha ao carregar dados do Firebase. Usando fallback local.', e.message);

        const localData = localStorage.getItem(STORAGE_KEY);
        if (localData) {
            const data = JSON.parse(localData);
            appState.matchHistory = data.matchHistory || [];
            appState.newsData = data.newsData || { noticias: [], avisos: [] };
            appState.lastUpdate = data.lastUpdate;
        }
    }
}

// =========================================================
// === 4. LÓGICA DE PLACAR (CÁLCULO E RENDERIZAÇÃO) =======
// =========================================================

function initializeStandings() {
    Object.keys(TEAMS).forEach(category => {
        appState.tableData[category] = TEAMS[category].map(team => ({
            team: team, jogos: 0, vitorias: 0, empates: 0, derrotas: 0,
            golsFeitos: 0, golsSofridos: 0, amarelos: 0, vermelhos: 0,
            saldoGols: 0, pontos: 0
        }));
    });
}

function processMatchResult(match) {
    try {
        const categoria = match.categoria;
        const pontosA = parseInt(match.pontosA) || 0;
        const pontosB = parseInt(match.pontosB) || 0;

        if (!appState.tableData[categoria]) return;

        const teamA = appState.tableData[categoria].find(t => t.team === match.timeA);
        const teamB = appState.tableData[categoria].find(t => t.team === match.timeB);

        if (!teamA || !teamB) { return; }

        teamA.jogos += 1; teamB.jogos += 1;
        // Cartões (mantidos no cálculo, mas não exibidos no placar)
        teamA.amarelos += parseInt(match.amarelosA) || 0; teamB.amarelos += parseInt(match.amarelosB) || 0;
        teamA.vermelhos += parseInt(match.vermelhosA) || 0; teamB.vermelhos += parseInt(match.vermelhosB) || 0;

        teamA.golsFeitos += pontosA; teamA.golsSofridos += pontosB;
        teamB.golsFeitos += pontosB; teamB.golsSofridos += pontosA;

        if (pontosA > pontosB) {
            teamA.vitorias += 1; teamA.pontos += 3; teamB.derrotas += 1;
        } else if (pontosB > pontosA) {
            teamB.vitorias += 1; teamB.pontos += 3; teamA.derrotas += 1;
        } else {
            teamA.empates += 1; teamA.pontos += 1; teamB.empates += 1; teamB.pontos += 1;
        }
        teamA.saldoGols = teamA.golsFeitos - teamA.golsSofridos;
        teamB.saldoGols = teamB.golsFeitos - teamB.golsSofridos;
    } catch (e) {
        console.error("Erro ao processar o resultado da partida:", e, match);
    }
}

function calculateStandingsFromHistory() {
    initializeStandings();
    appState.matchHistory.forEach(match => {
        if (match && match.categoria && match.timeA && match.timeB) {
            processMatchResult(match);
        }
    });
}

function renderPlacarTables() {
    Object.keys(appState.tableData).forEach(categoria => {
        const table = document.getElementById(categoria);
        if (!table) return;

        const tbody = table.querySelector('tbody');
        const sortedTeams = [...appState.tableData[categoria]].sort((a, b) => {
            if (b.pontos !== a.pontos) return b.pontos - a.pontos;
            if (b.saldoGols !== a.saldoGols) return b.saldoGols - a.saldoGols;
            return b.golsFeitos - a.golsFeitos;
        });

        tbody.innerHTML = '';
        sortedTeams.forEach((team, index) => {
            const row = tbody.insertRow();
            const rankClass = index === 0 ? 'rank-1' : (index === 1 ? 'rank-2' : (index === 2 ? 'rank-3' : ''));
            row.className = rankClass;

            const isFutsal = categoria.includes('futsal');
            const gfLabel = isFutsal ? 'GF' : 'PF';
            const gsLabel = isFutsal ? 'GS' : 'PS';

            row.innerHTML = `
                <td data-label="Pos">${index + 1}º</td>
                <td data-label="Time">${team.team}</td>
                <td data-label="J">${team.jogos}</td>
                <td data-label="V">${team.vitorias}</td>
                <td data-label="E">${team.empates}</td>
                <td data-label="D">${team.derrotas}</td>
                <td data-label="${gfLabel}">${team.golsFeitos}</td>
                <td data-label="${gsLabel}">${team.golsSofridos}</td>
                <td data-label="SG">${team.saldoGols >= 0 ? '+' : ''}${team.saldoGols}</td>
                <td data-label="Pts"><strong>${team.pontos}</strong></td>
            `;
        });
    });
}

function renderPlacarStats() {
    let totalJogos = 0;
    let totalGols = 0;
    let totalCestas = 0;
    let totalPontosVolei = 0;

    Object.keys(appState.tableData).forEach(categoria => {
        const categoryData = appState.tableData[categoria];
        const isFutsal = categoria.includes('futsal');
        const isBasquete = categoria.includes('basquete');
        const isVolei = categoria.includes('volei');

        categoryData.forEach(team => {
            totalJogos += team.jogos;
            if (isFutsal) { totalGols += team.golsFeitos; }
            else if (isBasquete) { totalCestas += team.golsFeitos; }
            else if (isVolei) { totalPontosVolei += team.golsFeitos; }
        });
    });

    totalJogos = Math.floor(totalJogos / 2);

    const elJogos = document.getElementById('totalJogos');
    const elGols = document.getElementById('totalGols');
    const elCestas = document.getElementById('totalCestas');
    const elPontosVolei = document.getElementById('totalPontosVolei');

    if (elJogos) elJogos.textContent = totalJogos;
    if (elGols) elGols.textContent = totalGols + ' ⚽';
    if (elCestas) elCestas.textContent = totalCestas + ' 🏀';
    if (elPontosVolei) elPontosVolei.textContent = totalPontosVolei + ' 🏐';
}

function updatePlacarView() {
    loadPublicData().then(() => {
        calculateStandingsFromHistory();
        renderPlacarTables();
        renderPlacarStats();

        // Atualiza o timestamp no rodapé se o elemento existir
        const lastUpdateText = document.querySelector('footer .last-update');
        if (lastUpdateText) {
            lastUpdateText.textContent = `Última atualização: ${appState.lastUpdate}`;
        }
    });
}


// =========================================================
// === 5. LÓGICA DE ADMIN (ESCRITA DE DADOS) ===============
// =========================================================

const matchHistoryCollection = collection(db, `artifacts/${window.__app_id}/public/data/matchHistory`);
const newsDocRef = doc(db, `artifacts/${window.__app_id}/public/data/newsData`, "comunicados");

function populateAdminSelects() {
    const categories = Object.keys(TEAMS);
    const selectCategoria = document.getElementById('match-categoria');
    if (!selectCategoria) return;

    selectCategoria.innerHTML = '<option value="">Selecione a Categoria</option>';

    categories.forEach(cat => {
        const opt = document.createElement('option');
        opt.value = cat;
        const displayCategory = cat.split('-').map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(' ');
        opt.textContent = displayCategory;
        selectCategoria.appendChild(opt);
    });

    selectCategoria.onchange = function() {
        const teams = TEAMS[this.value] || [];
        const selectTimeA = document.getElementById('match-timeA');
        const selectTimeB = document.getElementById('match-timeB');

        if (selectTimeA) selectTimeA.innerHTML = '<option value="">Selecione o Time</option>';
        if (selectTimeB) selectTimeB.innerHTML = '<option value="">Selecione o Time</option>';

        if (selectTimeA && selectTimeB) {
            teams.forEach(team => {
                const optA = document.createElement('option');
                optA.value = team; optA.textContent = team;
                selectTimeA.appendChild(optA);

                const optB = document.createElement('option');
                optB.value = team; optB.textContent = team;
                selectTimeB.appendChild(optB);
            });
        }
    };
}

window.insertMatch = async function() {
    const matchData = {
        categoria: document.getElementById('match-categoria').value,
        timeA: document.getElementById('match-timeA').value,
        timeB: document.getElementById('match-timeB').value,
        pontosA: document.getElementById('match-pontosA').value,
        pontosB: document.getElementById('match-pontosB').value,
        amarelosA: '0', amarelosB: '0', // Ignorados na UI, mas mantidos no modelo
        vermelhosA: '0', vermelhosB: '0',
    };

    if (Object.values(matchData).some(v => v === '' || v === null)) {
        showErrorAlert('Por favor, preencha todos os campos obrigatórios.');
        return;
    }

    try {
        const matchRef = doc(matchHistoryCollection);
        await setDoc(matchRef, {...matchData, id: matchRef.id, timestamp: getCurrentTimestamp()});

        await updateStatusTimestamp();
        showSuccessAlert('Partida inserida com sucesso!');
        document.getElementById('match-form').reset();
        loadMatches();
        updatePlacarView(); // Força a atualização do placar público
    } catch (e) {
        showErrorAlert('Erro ao inserir partida. Verifique as Regras do Firebase.');
        console.error("Erro ao inserir partida:", e);
    }
}

window.deleteMatch = async function(matchId) {
    if (!confirm('Tem certeza que deseja EXCLUIR esta partida?')) { return; }

    try {
        const matchRef = doc(matchHistoryCollection, matchId);
        await deleteDoc(matchRef);

        await updateStatusTimestamp();
        showSuccessAlert('Partida excluída e placar sincronizado.');
        loadMatches();
        updatePlacarView(); // Força a atualização do placar público
    } catch (e) {
        showErrorAlert('Erro ao excluir partida.');
    }
}

window.loadMatches = async function() {
    const matchManagementList = document.getElementById('match-management-list');
    if (!matchManagementList) return;

    matchManagementList.innerHTML = '<p style="text-align: center; color: #718096;">Carregando partidas...</p>';

    try {
        const snapshot = await getDocs(query(matchHistoryCollection));
        const matches = snapshot.docs.map(doc => doc.data()).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

        if (matches.length === 0) {
            matchManagementList.innerHTML = '<p style="text-align: center; color: #718096;">Nenhuma partida registrada ainda.</p>';
            return;
        }

        matchManagementList.innerHTML = '';
        matches.forEach(match => {
            const item = document.createElement('div');
            item.className = 'match-item';
            item.innerHTML = `
                <p><strong>${match.categoria.toUpperCase()}</strong></p>
                <p>${match.timeA} ${match.pontosA} x ${match.pontosB} ${match.timeB}</p>
                <button onclick="window.deleteMatch('${match.id}')">Excluir</button>
            `;
            matchManagementList.appendChild(item);
        });
    } catch (e) {
        matchManagementList.innerHTML = '<p style="text-align: center; color: #e53e3e;">Erro ao carregar partidas.</p>';
    }
}

window.publishNews = async function() {
    const title = document.getElementById('news-title').value;
    const content = document.getElementById('news-content').value;

    if (!title || !content) {
        showErrorAlert('Preencha o título e o conteúdo da notícia.');
        return;
    }

    try {
        // Assume-se que as notícias são armazenadas em documentos individuais para simplificar o admin
        const newsRef = doc(collection(db, `artifacts/${window.__app_id}/public/data/news`));
        await setDoc(newsRef, {
            id: newsRef.id,
            title,
            content,
            timestamp: getCurrentTimestamp()
        });
        showSuccessAlert('Notícia publicada com sucesso!');
        document.getElementById('news-form').reset();
        loadNews();
    } catch (e) {
        showErrorAlert('Erro ao publicar notícia. Verifique as Regras do Firebase.');
    }
}

window.loadNews = async function() {
    const newsList = document.getElementById('news-management-list');
    if (!newsList) return;
    newsList.innerHTML = '<p style="text-align: center; color: #718096;">Carregando publicações...</p>';

    try {
        const snapshot = await getDocs(query(collection(db, `artifacts/${window.__app_id}/public/data/news`)));
        const news = snapshot.docs.map(doc => doc.data()).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

        if (news.length === 0) {
            newsList.innerHTML = '<p style="text-align: center; color: #718096;">Nenhuma notícia publicada ainda.</p>';
            return;
        }

        newsList.innerHTML = '';
        news.forEach(item => {
            const newsItem = document.createElement('div');
            newsItem.className = 'match-item';
            newsItem.innerHTML = `
                <p><strong>${item.title}</strong></p>
                <p class="news-content-snippet">${item.content.substring(0, 100)}${item.content.length > 100 ? '...' : ''}</p>
                <button onclick="window.deleteNews('${item.id}')">Excluir</button>
            `;
            newsList.appendChild(newsItem);
        });
    } catch (e) {
        newsList.innerHTML = '<p style="text-align: center; color: #e53e3e;">Erro ao carregar notícias.</p>';
    }
}

window.deleteNews = async function(newsId) {
    if (!confirm('Tem certeza que deseja EXCLUIR esta notícia/aviso?')) { return; }

    try {
        const newsRef = doc(collection(db, `artifacts/${window.__app_id}/public/data/news`), newsId);
        await deleteDoc(newsRef);
        showSuccessAlert('Notícia/aviso excluído com sucesso!');
        loadNews();
        updatePlacarView(); // Força a atualização da Home/Notícias
    } catch (e) {
        showErrorAlert('Erro ao excluir notícia.');
    }
}

window.resetAllData = async function() {
    if (!confirm('ATENÇÃO: Você tem certeza que deseja ZERAR TODOS OS DADOS do sistema? Esta ação é IRREVERSÍVEL!')) {
        return;
    }

    // Código simplificado para resetar dados (requer regras de escrita no Firebase)
    // Em um ambiente real, esta função deveria ser protegida por um Cloud Function.
    try {
        await runTransaction(db, async (transaction) => {
            const matchSnapshot = await getDocs(query(matchHistoryCollection));
            matchSnapshot.docs.forEach(doc => transaction.delete(doc.ref));

            const newsSnapshot = await getDocs(query(collection(db, `artifacts/${window.__app_id}/public/data/news`)));
            newsSnapshot.docs.forEach(doc => transaction.delete(doc.ref));

            await updateStatusTimestamp(); // Atualiza o timestamp de status
        });

        showSuccessAlert('Todos os dados foram zerados com sucesso!');
        window.logout(); // Sai do admin para recarregar o placar limpo
    } catch (e) {
        showErrorAlert('Erro ao zerar dados. Verifique suas permissões de escrita no Firebase.');
    }
}


// =========================================================
// === 6. LÓGICA DE NOTÍCIAS (PÁGINA E HOME) ===============
// =========================================================

function renderNewsList(newsData) {
    const noticiasList = document.getElementById('noticiasList');
    const avisosList = document.getElementById('avisosList');
    if (!noticiasList || !avisosList) return; // Se não for a página de notícias

    const createListItem = (item) => {
        const li = document.createElement('li');
        const safeText = item.content ? item.content.replace(/</g, "&lt;").replace(/>/g, "&gt;") : 'Sem conteúdo.';
        li.innerHTML = `<strong>${item.timestamp || 'Data N/A'}</strong>${safeText}`;
        return li;
    };

    // Renderiza Avisos
    if (newsData.avisos && newsData.avisos.length > 0) {
        avisosList.innerHTML = '';
        newsData.avisos.forEach(item => avisosList.appendChild(createListItem(item)));
    } else {
        avisosList.innerHTML = '<li>Nenhum aviso importante publicado.</li>';
    }

    // Renderiza Notícias
    if (newsData.noticias && newsData.noticias.length > 0) {
        noticiasList.innerHTML = '';
        newsData.noticias.forEach(item => noticiasList.appendChild(createListItem(item)));
    } else {
        noticiasList.innerHTML = '<li>Nenhuma notícia publicada ainda.</li>';
    }
}

function renderNewsHome(newsData) {
    const noticiasList = document.getElementById('noticiasHomeList');
    const avisosList = document.getElementById('avisosHomeList');
    if (!noticiasList || !avisosList) return; // Se não for a página inicial

    const createListItem = (item) => {
        const li = document.createElement('li');
        const safeText = item.content ? item.content.replace(/</g, "&lt;").replace(/>/g, "&gt;") : 'Sem conteúdo.';
        li.innerHTML = `<span class="data-aviso">${item.timestamp || 'Data N/A'}</span>${safeText}`;
        return li;
    };

    // Renderiza Avisos (Máximo 3)
    avisosList.innerHTML = '';
    const avisos = newsData.avisos || [];
    if (avisos.length > 0) {
        avisos.slice(0, 3).forEach(item => avisosList.appendChild(createListItem(item)));
    } else {
        avisosList.innerHTML = '<li>Nenhum aviso recente.</li>';
    }

    // Renderiza Notícias (Máximo 3)
    noticiasList.innerHTML = '';
    const noticias = newsData.noticias || [];
    if (noticias.length > 0) {
        noticias.slice(0, 3).forEach(item => noticiasList.appendChild(createListItem(item)));
    } else {
        noticiasList.innerHTML = '<li>Nenhuma notícia recente.</li>';
    }
}

// =========================================================
// === 7. LÓGICA DE GALERIA (CARROSSEL) ====================
// =========================================================

function setupCarousel(trackId, prevBtnId, nextBtnId) {
    let currentSlide = 0;
    const track = document.getElementById(trackId);
    if (!track) return;

    const slides = document.querySelectorAll(`#${trackId} .carousel-slide`);
    const totalSlides = slides.length;

    function updateCarousel() {
        if (totalSlides === 0) return;
        if (currentSlide < 0) {
            currentSlide = totalSlides - 1;
        } else if (currentSlide >= totalSlides) {
            currentSlide = 0;
        }
        const offset = -currentSlide * 100;
        track.style.transform = `translateX(${offset}%)`;
    }

    const prevBtn = document.getElementById(prevBtnId);
    const nextBtn = document.getElementById(nextBtnId);

    if (prevBtn) prevBtn.onclick = () => { currentSlide--; updateCarousel(); };
    if (nextBtn) nextBtn.onclick = () => { currentSlide++; updateCarousel(); };

    // Inicializa
    updateCarousel();
}

// =========================================================
// === 8. INICIALIZAÇÃO DE PÁGINAS =========================
// =========================================================

function initializeHome() {
    // Lógica específica da Home (Modal e Notícias)
    function setupModal() {
        const modal = document.getElementById("regulamentoModal");
        const btn = document.getElementById("openRegulamentoModal");
        const span = document.querySelector("#regulamentoModal .close");

        if (!modal || !btn || !span) return;

        btn.onclick = function () { modal.style.display = "block"; document.body.style.overflow = 'hidden'; }
        span.onclick = function () { modal.style.display = "none"; document.body.style.overflow = 'auto'; }
        window.onclick = function (event) {
          if (event.target == modal) { modal.style.display = "none"; document.body.style.overflow = 'auto'; }
        }
    }

    setupModal();
    // A Home só precisa ler os dados e renderizar as notícias
    loadPublicData().then(() => {
        renderNewsHome(appState.newsData);
    });
    // Atualização periódica apenas de notícias na Home
    setInterval(() => { loadPublicData().then(() => renderNewsHome(appState.newsData)); }, 10000);
}

function initializeNoticias() {
    // Lógica específica da página de Notícias
    loadPublicData().then(() => {
        renderNewsList(appState.newsData);
    });
    setInterval(() => { loadPublicData().then(() => renderNewsList(appState.newsData)); }, 10000);
}

function initializePlacar() {
    // Lógica específica da página de Placar
    updatePlacarView();
    setInterval(updatePlacarView, REFRESH_INTERVAL);
}

function initializeAdmin() {
    // Lógica específica do Painel Admin
    const tabs = document.querySelectorAll('.tabs button');
    tabs.forEach(btn => {
        btn.onclick = function() {
            document.querySelectorAll('.tab-content').forEach(tab => tab.style.display = 'none');
            document.querySelectorAll('.tabs button').forEach(b => b.classList.remove('active'));
            document.getElementById(this.dataset.tab).style.display = 'block';
            this.classList.add('active');
        }
        // Inicializa a primeira aba
        if (btn.classList.contains('active')) btn.click();
    });

    populateAdminSelects();
    window.loadMatches(); // Carrega as partidas assim que o admin abre
    window.loadNews(); // Carrega as notícias
}

function initializeGaleria() {
    // Lógica específica da Galeria (Carrossel)
    setupCarousel('carouselTrack', 'prevBtn', 'nextBtn');
}

// =========================================================
// === 9. GERENCIADOR DE INICIALIZAÇÃO DE PÁGINA =============
// =========================================================

function initPageManager() {
    const path = window.location.pathname;
    // O nome do arquivo HTML no final do caminho (index.html, placar.html, etc.)
    const pageName = path.substring(path.lastIndexOf('/') + 1) || 'index.html';

    // 1. Lógica de Login/Admin (comum a Admin e Placar)
    if (pageName.includes('placar') || pageName.includes('admin') || pageName.includes('placar_e_admin_unico')) {
        // Se for uma das páginas que podem conter o admin (ou se for o unificado)
        if (document.getElementById('login-form-wrapper')) {
            // Este bloco gerencia a visualização do login/placar/admin
            window.login = function() {
                const passwordInput = document.getElementById('login-password').value;
                if (passwordInput === ADMIN_PASSWORD) { appState.isLoggedIn = true; handleViewChange(); }
                else { showErrorAlert('Senha incorreta.'); }
            }
            window.logout = function() { appState.isLoggedIn = false; handleViewChange(); }
            window.handleViewChange = function() {
                if (appState.isLoggedIn) {
                    if (document.getElementById('admin-panel')) {
                        document.getElementById('placar-view').style.display = 'none';
                        document.getElementById('login-form-wrapper').style.display = 'none';
                        document.getElementById('admin-panel').style.display = 'block';
                        initializeAdmin();
                    }
                    if (document.getElementById('login-toggle-btn')) {
                         document.getElementById('login-toggle-btn').textContent = 'Sair';
                         document.getElementById('login-toggle-btn').onclick = window.logout;
                    }
                } else {
                    document.getElementById('placar-view').style.display = 'block';
                    if (document.getElementById('login-form-wrapper')) document.getElementById('login-form-wrapper').style.display = 'none';
                    if (document.getElementById('admin-panel')) document.getElementById('admin-panel').style.display = 'none';

                    if (document.getElementById('login-toggle-btn')) {
                        document.getElementById('login-toggle-btn').textContent = 'Admin Login';
                        document.getElementById('login-toggle-btn').onclick = function() {
                            if (document.getElementById('login-form-wrapper').style.display === 'block') {
                                document.getElementById('login-form-wrapper').style.display = 'none';
                                document.getElementById('placar-view').style.display = 'block';
                            } else {
                                document.getElementById('login-form-wrapper').style.display = 'block';
                                document.getElementById('placar-view').style.display = 'none';
                            }
                        };
                    }
                    updatePlacarView();
                }
            };
            window.handleViewChange(); // Inicia a visualização
            if (document.getElementById('login-toggle-btn')) document.getElementById('login-toggle-btn').style.display = 'block';
        }
        
        if (pageName.includes('placar')) {
            initializePlacar();
        }
        if (pageName.includes('admin')) {
            // Se for o arquivo admin.html original, inicia diretamente o painel
            if (document.getElementById('login-screen')) {
                 document.getElementById('login-screen').style.display = 'block';
            }
        }
    }

    // 2. Lógica específica da página (Se não for Admin/Placar)
    if (pageName === 'index.html' && document.getElementById('openRegulamentoModal')) {
        initializeHome();
    }
    if (pageName === 'noticias.html' && document.getElementById('noticiasList')) {
        initializeNoticias();
    }
    if (pageName === 'galeria.html' && document.getElementById('carouselTrack')) {
        initializeGaleria();
    }
    // Cronograma e Turmas não têm JS dinâmico/Firebase
}


window.addEventListener('load', initPageManager);
