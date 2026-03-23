# 🏗️ Estructura Completa del Repositorio
## CIS v4 — DeFi Trading Dashboard + Smart Contract

---

## 📁 ÁRBOL COMPLETO DEL REPO

```
cis-trading-dashboard/
│
├── 📄 README.md                          ← Documentación principal
├── 📄 .gitignore                         ← Excluir node_modules, .env, etc.
├── 📄 .env.example                       ← Variables de entorno de ejemplo (sin secrets)
│
│
├── 🌐 FRONTEND  ─────────────────────────────────────────────────
│
├── 📄 index.html                         ← Dashboard principal
├── 📄 styles.css                         ← Estilos globales
│
├── js/
│   ├── 📄 engine.js                      ← Motor indicador (Pine → JS)
│   ├── 📄 wallet.js                      ← MetaMask + balance
│   ├── 📄 trading.js                     ← Bot + órdenes + P&L
│   └── 📄 app.js                         ← UI controller + gráfico
│
│
├── 🔗 SMART CONTRACT  ───────────────────────────────────────────
│
├── contracts/
│   ├── 📄 CISTradingVault.sol            ← Contrato principal (vault + órdenes)
│   ├── 📄 CISOrderExecutor.sol           ← Ejecutor de órdenes del bot
│   └── interfaces/
│       └── 📄 ICISTradingVault.sol       ← Interface del vault
│
├── scripts/
│   ├── 📄 deploy.js                      ← Script de deploy (Hardhat)
│   └── 📄 verify.js                      ← Verificación en Etherscan
│
├── test/
│   ├── 📄 CISTradingVault.test.js        ← Tests del vault
│   └── 📄 CISOrderExecutor.test.js       ← Tests del ejecutor
│
│
├── ⚙️  CONFIG  ──────────────────────────────────────────────────
│
├── 📄 hardhat.config.js                  ← Config de Hardhat (redes, compilador)
├── 📄 package.json                       ← Dependencias del proyecto
└── 📄 package-lock.json                  ← Lock file (auto-generado)
```

---

## 📋 ORDEN DE SUBIDA AL REPO (paso a paso)

### FASE 1 — Lo que tienes ahora (frontend puro)

```
Sube estos archivos PRIMERO. Ya están listos y funcionan sin nada más.

✅ index.html
✅ styles.css
✅ js/engine.js
✅ js/wallet.js
✅ js/trading.js
✅ js/app.js
✅ README.md
```

```bash
# Comandos exactos:
git init
git add index.html styles.css js/ README.md
git commit -m "feat: frontend dashboard + CIS indicator engine"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/cis-trading-dashboard.git
git push -u origin main
```

---

### FASE 2 — Configuración del entorno de desarrollo

Crea estos dos archivos ANTES de agregar contratos:

**`.gitignore`**
```
node_modules/
.env
artifacts/
cache/
coverage/
typechain/
.hardhat/
dist/
*.local
```

**`.env.example`** (este SÍ se sube al repo, sin valores reales)
```
# Red de deploy
NETWORK=localhost

# Claves (NUNCA subir el .env real)
PRIVATE_KEY=0xyour_wallet_private_key_here
INFURA_KEY=your_infura_project_id
ALCHEMY_KEY=your_alchemy_api_key

# Verificación de contratos
ETHERSCAN_API_KEY=your_etherscan_api_key

# Dirección del contrato desplegado (se llena después del deploy)
VAULT_CONTRACT_ADDRESS=
EXECUTOR_CONTRACT_ADDRESS=
```

```bash
git add .gitignore .env.example
git commit -m "config: add gitignore and env template"
git push
```

---

### FASE 3 — Inicializar entorno Hardhat (contratos)

```bash
# Instalar dependencias de desarrollo
npm init -y
npm install --save-dev hardhat @nomicfoundation/hardhat-toolbox
npm install --save-dev @openzeppelin/contracts dotenv

# Inicializar Hardhat
npx hardhat init
# Elegir: "Create a JavaScript project"
```

**`hardhat.config.js`** (reemplazar el que genera Hardhat):
```js
require("@nomicfoundation/hardhat-toolbox");
require("dotenv").config();

module.exports = {
  solidity: {
    version: "0.8.24",
    settings: { optimizer: { enabled: true, runs: 200 } }
  },
  networks: {
    // Red local para desarrollo
    localhost: {
      url: "http://127.0.0.1:8545",
    },
    // Testnet (para pruebas reales sin dinero real)
    sepolia: {
      url: `https://sepolia.infura.io/v3/${process.env.INFURA_KEY}`,
      accounts: [process.env.PRIVATE_KEY],
    },
    // Mainnet (solo cuando todo esté auditado)
    mainnet: {
      url: `https://mainnet.infura.io/v3/${process.env.INFURA_KEY}`,
      accounts: [process.env.PRIVATE_KEY],
    },
    // Alternativas L2 (más baratas)
    arbitrum: {
      url: "https://arb1.arbitrum.io/rpc",
      accounts: [process.env.PRIVATE_KEY],
    },
    base: {
      url: "https://mainnet.base.org",
      accounts: [process.env.PRIVATE_KEY],
    },
  },
  etherscan: {
    apiKey: process.env.ETHERSCAN_API_KEY,
  },
};
```

```bash
git add hardhat.config.js package.json package-lock.json
git commit -m "config: hardhat setup with multi-network support"
git push
```

---

### FASE 4 — Smart Contract principal

**`contracts/CISTradingVault.sol`** — estructura base:

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/**
 * @title CISTradingVault
 * @notice Vault que recibe depósitos y ejecuta órdenes del bot CIS v4
 * @dev Las señales llegan desde el frontend via MetaMask → este contrato
 */
contract CISTradingVault is Ownable, ReentrancyGuard {

    // ── Estructuras ──────────────────────────────────────────
    struct Position {
        address trader;
        bool    isLong;
        uint256 entryPrice;    // precio de entrada (8 decimales)
        uint256 size;          // tamaño en wei
        uint256 tp1Price;
        uint256 tp2Price;
        uint256 slPrice;
        bool    tp1Hit;
        bool    isOpen;
        uint256 openedAt;
    }

    struct UserAccount {
        uint256 balance;       // ETH depositado
        uint256 totalDeposited;
        uint256 realizedPnl;   // P&L acumulado
        uint256 positionCount;
    }

    // ── State ────────────────────────────────────────────────
    mapping(address => UserAccount) public accounts;
    mapping(uint256 => Position)    public positions;
    uint256 public nextPositionId;
    address public botExecutor;    // dirección autorizada a ejecutar órdenes
    uint256 public feeRate = 10;   // 0.1% en basis points (10 = 0.1%)

    // ── Events ───────────────────────────────────────────────
    event Deposited(address indexed user, uint256 amount);
    event Withdrawn(address indexed user, uint256 amount);
    event PositionOpened(uint256 indexed id, address indexed trader, bool isLong, uint256 entryPrice, uint256 size);
    event PositionClosed(uint256 indexed id, address indexed trader, int256 pnl, string reason);
    event TP1Hit(uint256 indexed id, uint256 price);
    event BotExecutorUpdated(address indexed newExecutor);

    // ── Modifiers ────────────────────────────────────────────
    modifier onlyBot() {
        require(msg.sender == botExecutor || msg.sender == owner(), "Not authorized");
        _;
    }

    constructor(address _botExecutor) Ownable(msg.sender) {
        botExecutor = _botExecutor;
    }

    // ── Deposit / Withdraw ───────────────────────────────────
    function deposit() external payable nonReentrant {
        require(msg.value > 0, "Zero deposit");
        accounts[msg.sender].balance       += msg.value;
        accounts[msg.sender].totalDeposited += msg.value;
        emit Deposited(msg.sender, msg.value);
    }

    function withdraw(uint256 amount) external nonReentrant {
        UserAccount storage acc = accounts[msg.sender];
        require(acc.balance >= amount, "Insufficient balance");
        acc.balance -= amount;
        (bool ok,) = msg.sender.call{value: amount}("");
        require(ok, "Transfer failed");
        emit Withdrawn(msg.sender, amount);
    }

    // ── Open Position (called by bot or user) ────────────────
    function openPosition(
        address trader,
        bool    isLong,
        uint256 entryPrice,
        uint256 size,
        uint256 tp1Price,
        uint256 tp2Price,
        uint256 slPrice
    ) external onlyBot returns (uint256 positionId) {
        UserAccount storage acc = accounts[trader];
        require(acc.balance >= size, "Insufficient balance");

        acc.balance -= size;
        positionId   = nextPositionId++;

        positions[positionId] = Position({
            trader:     trader,
            isLong:     isLong,
            entryPrice: entryPrice,
            size:       size,
            tp1Price:   tp1Price,
            tp2Price:   tp2Price,
            slPrice:    slPrice,
            tp1Hit:     false,
            isOpen:     true,
            openedAt:   block.timestamp
        });

        acc.positionCount++;
        emit PositionOpened(positionId, trader, isLong, entryPrice, size);
    }

    // ── Close Position (called by bot when TP/SL hit) ────────
    function closePosition(
        uint256 positionId,
        uint256 closePrice,
        string calldata reason
    ) external onlyBot nonReentrant {
        Position storage pos = positions[positionId];
        require(pos.isOpen, "Not open");

        int256 pnl = _calculatePnl(pos, closePrice);
        pos.isOpen = false;

        UserAccount storage acc = accounts[pos.trader];
        uint256 returned = pos.size;
        if (pnl > 0) {
            returned += uint256(pnl);
        } else if (pnl < 0) {
            uint256 loss = uint256(-pnl);
            returned = returned > loss ? returned - loss : 0;
        }

        // Deduct fee
        uint256 fee = (returned * feeRate) / 10000;
        returned   -= fee;

        acc.balance     += returned;
        acc.realizedPnl  = pnl >= 0
            ? acc.realizedPnl + uint256(pnl)
            : acc.realizedPnl;

        emit PositionClosed(positionId, pos.trader, pnl, reason);
    }

    // ── Internal P&L calc ────────────────────────────────────
    function _calculatePnl(Position storage pos, uint256 closePrice)
        internal view returns (int256)
    {
        int256 entry = int256(pos.entryPrice);
        int256 close = int256(closePrice);
        int256 size  = int256(pos.size);

        if (pos.isLong) {
            return (close - entry) * size / entry;
        } else {
            return (entry - close) * size / entry;
        }
    }

    // ── Admin ────────────────────────────────────────────────
    function setBotExecutor(address _bot) external onlyOwner {
        botExecutor = _bot;
        emit BotExecutorUpdated(_bot);
    }

    function setFeeRate(uint256 _rate) external onlyOwner {
        require(_rate <= 100, "Max 1%");
        feeRate = _rate;
    }

    function getAccount(address user) external view
        returns (uint256 balance, uint256 deposited, uint256 pnl, uint256 positions_)
    {
        UserAccount storage acc = accounts[user];
        return (acc.balance, acc.totalDeposited, acc.realizedPnl, acc.positionCount);
    }

    receive() external payable { revert("Use deposit()"); }
}
```

```bash
git add contracts/
git commit -m "feat: CISTradingVault smart contract"
git push
```

---

### FASE 5 — Script de deploy

**`scripts/deploy.js`**:
```js
const { ethers } = require("hardhat");

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying with:", deployer.address);
  console.log("Balance:", ethers.formatEther(await ethers.provider.getBalance(deployer.address)));

  // El bot executor puede ser la misma wallet del deployer inicialmente
  const Vault = await ethers.getContractFactory("CISTradingVault");
  const vault = await Vault.deploy(deployer.address);
  await vault.waitForDeployment();

  const address = await vault.getAddress();
  console.log("✅ CISTradingVault deployed to:", address);
  console.log("Add this to your .env:");
  console.log("VAULT_CONTRACT_ADDRESS=" + address);
}

main().catch(e => { console.error(e); process.exit(1); });
```

---

### FASE 6 — Integrar contrato en el frontend

En `js/wallet.js`, agregar después del connect:

```js
// Cargar contrato desplegado
const CONTRACT_ABI = [ /* pegar ABI del artifacts/ después del deploy */ ];
const CONTRACT_ADDRESS = "0x..."; // desde .env o config.js

async function getContract() {
  const provider = new ethers.BrowserProvider(window.ethereum);
  const signer   = await provider.getSigner();
  return new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
}

async function depositToContract(amountEth) {
  const contract = await getContract();
  const tx = await contract.deposit({ value: ethers.parseEther(amountEth.toString()) });
  await tx.wait();
  return tx.hash;
}
```

En `js/trading.js`, reemplazar `placeOrder()` con:
```js
async function placeOrderOnChain(side, size, tp1, tp2, sl, currentPrice) {
  const contract  = await getContract();
  const isLong    = side === 'long';
  const sizeWei   = ethers.parseEther(size.toString());
  const tp1Price  = Math.round(tp1 * 1e8);   // 8 decimales como Chainlink
  const tp2Price  = Math.round(tp2 * 1e8);
  const slPrice   = Math.round(sl  * 1e8);
  const entryPrice= Math.round(currentPrice * 1e8);

  const tx = await contract.openPosition(
    await signer.getAddress(),
    isLong, entryPrice, sizeWei, tp1Price, tp2Price, slPrice
  );
  await tx.wait();
  addLog('⛓️ Position opened on-chain: ' + tx.hash, 'profit');
}
```

---

## 🌿 ESTRATEGIA DE RAMAS

```
main          ← Producción / GitHub Pages (solo frontend estable)
│
├── develop   ← Rama de desarrollo principal
│   │
│   ├── feature/chart-lightweight     ← Gráfico con Lightweight Charts
│   ├── feature/binance-websocket     ← Feed real de precios
│   ├── feature/contract-vault        ← Smart contract + integración
│   ├── feature/multi-strategy        ← Múltiples estrategias
│   └── feature/notifications         ← Telegram / email alerts
│
└── testnet   ← Deploy en Sepolia/Mumbai para pruebas reales
```

```bash
# Flujo de trabajo recomendado:
git checkout -b develop
git checkout -b feature/binance-websocket
# ... trabajas ...
git commit -m "feat: binance ws price feed"
git checkout develop
git merge feature/binance-websocket
git push origin develop
```

---

## 📦 package.json recomendado

```json
{
  "name": "cis-trading-dashboard",
  "version": "1.0.0",
  "description": "CIS v4 DeFi Trading Dashboard",
  "scripts": {
    "dev":        "npx serve . -l 3000",
    "compile":    "npx hardhat compile",
    "test":       "npx hardhat test",
    "deploy:local":   "npx hardhat node & npx hardhat run scripts/deploy.js --network localhost",
    "deploy:testnet": "npx hardhat run scripts/deploy.js --network sepolia",
    "deploy:mainnet": "npx hardhat run scripts/deploy.js --network mainnet",
    "verify":     "npx hardhat run scripts/verify.js --network sepolia"
  },
  "devDependencies": {
    "@nomicfoundation/hardhat-toolbox": "^4.0.0",
    "hardhat": "^2.22.0",
    "@openzeppelin/contracts": "^5.0.0",
    "dotenv": "^16.0.0"
  }
}
```

---

## 🗺️ ROADMAP DE DESARROLLO

```
AHORA (Semana 1-2)
  ✅ Frontend dashboard funcional
  ✅ Motor CIS v4 en JS
  ✅ Wallet MetaMask
  ✅ Bot simulado con órdenes
  ✅ P&L tracking

PRÓXIMO (Semana 3-4)
  🔲 Feed real de precios (Binance WebSocket)
  🔲 Gráfico de velas con Lightweight Charts
  🔲 Señales del bot pintadas sobre el gráfico en tiempo real

MEDIANO PLAZO (Mes 2)
  🔲 Smart contract CISTradingVault en Sepolia testnet
  🔲 Depósito/retiro real con MetaMask
  🔲 Ejecución de órdenes on-chain desde el bot

LARGO PLAZO (Mes 3+)
  🔲 Integración con Chainlink Price Feeds (oráculos de precio)
  🔲 Auditoría del smart contract
  🔲 Deploy en mainnet / L2 (Arbitrum, Base)
  🔲 Notificaciones Telegram del bot
```

---

## ⚡ COMANDOS RÁPIDOS DE REFERENCIA

```bash
# Clonar y correr localmente
git clone https://github.com/TU_USUARIO/cis-trading-dashboard
cd cis-trading-dashboard
npx serve . -l 3000
# Abrir http://localhost:3000

# Red local de contratos
npx hardhat node                                    # levanta blockchain local
npx hardhat run scripts/deploy.js --network localhost
npx hardhat test

# Testnet (necesitas ETH de testnet de https://sepoliafaucet.com)
cp .env.example .env       # llenar con tus claves
npx hardhat run scripts/deploy.js --network sepolia

# GitHub Pages (deploy frontend)
git push origin main       # si Pages está configurado → auto-deploy
```
