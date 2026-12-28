# Unstamp

Web app per firmare insieme un documento e ottenere una prova verificabile su blockchain.
Sulla blockchain va solo l'impronta (hash SHA-256) del documento, mai il documento.

Progetto d'esame di *Software Architecture and Pattern Design* (Politecnico di Bari, A.A. 2026/2027),
gruppo 26: Luca Carofiglio e Nicola Maria Gramegna.

> Progetto didattico: la blockchain è una rete locale di prova, le e-mail arrivano in una casella di
> prova (Mailpit) e il controllo del profilo è simulato. **Usare solo dati inventati.**

## Storia del repository

Questo repository contiene la ricostruzione e ricopia in bella, modulo per modulo, di una prima
versione completa del progetto realizzata a novembre 2026. La ricostruzione è stata fatta da
Luca Carofiglio e Nicola Maria Gramegna dal 19 al 28 dicembre 2026.

## Cosa fa

1. Registrazione e accesso con e-mail e password; collegamento del wallet MetaMask, usato solo per firmare.
2. Creazione di una sessione di firma con un PDF (o una foto convertita in PDF nel browser); la bozza
   dell'invito è proposta da un modello linguistico e confermata dal creatore.
3. Inviti per e-mail e notifiche nell'app; l'invitato accetta o rifiuta; la sessione scade dopo un termine.
4. Ogni partecipante legge il PDF e firma con il wallet. Con tutte le firme, lo smart contract le
   verifica e registra la sessione.
5. E-mail finale con il PDF originale, un attestato con codice QR e il riferimento alla registrazione;
   poi il server cancella il documento.
6. Verifica pubblica: chiunque abbia il PDF può controllare che sia quello registrato.
7. Annullamento prima delle firme e revoca dopo, con l'accordo di tutti i firmatari.

## Prerequisiti

- **Docker Desktop** avviato (su Windows con WSL 2).
- **Git**.
- **MetaMask** nel browser, per firmare. Non servono fondi né reti da aggiungere.
- **Node.js 24** o successivo, per i test, lo script di reset e la prova del percorso completo.

## Avvio

Nella cartella del progetto:

```bash
docker compose up -d --build
```

La prima volta servono alcuni minuti per scaricare e costruire le immagini; le volte successive
basta `docker compose up -d`. Il comando avvia database, casella di posta, blockchain locale,
pubblicazione dello smart contract, API, worker e sito. Per controllare i servizi: `docker compose ps`.

### Configurazione (facoltativa)

Senza configurazione l'app funziona e il modello linguistico risponde con testi di esempio
etichettati. Per usare Gemini o cambiare le porte:

```bash
cp .env.example .env
```

e scrivere i valori in `.env` (per esempio `GEMINI_API_KEY`). Il file `.env` contiene valori
riservati e **non va mai su Git**. Dopo una modifica: `docker compose up -d`.

## Indirizzi

| Servizio | Indirizzo | Uso |
|---|---|---|
| Sito | http://localhost:5173 | L'applicazione |
| Mailpit | http://localhost:8025 | Casella di posta di prova |
| API | http://localhost:3000/api/health | Server API |
| Nodo Hardhat | http://localhost:8545 | Blockchain locale (chainId 31337) |
| MongoDB | `mongodb://localhost:27017` | Database |

## Prova del percorso completo

Con l'app avviata, questo comando percorre tutto il cammino (due account inventati, sessione,
firme, registrazione sulla blockchain, e-mail finale, verifica):

```bash
cd backend
npm install
npm run prova:percorso
```

## Arresto e reset

```bash
docker compose down
```

I dati del database e i file restano nei volumi Docker, mentre la blockchain locale riparte da zero
a ogni riavvio del nodo. Per riallineare tutto (database, file, e-mail di prova e blockchain):

```bash
node scripts/reset-demo.js
```

## Test

Ogni cartella ha i propri test; la prima volta serve `npm install`. I test del back end usano
MongoDB, Mailpit e il nodo Hardhat: prima avviare i servizi con `docker compose up -d`.

```bash
cd blockchain && npm install && npx hardhat compile && npm test   # smart contract
cd backend && npm install && npm test                             # API, coda, worker
cd frontend && npm install && npm test                            # client web
```

I test lavorano su database separati con nomi casuali, cancellati alla fine.

## Avvio a mano (sviluppo)

```bash
docker compose up -d mongo mailpit hardhat
cd blockchain && npm install && npm run deploy:localhost
```

Poi, in tre terminali separati:

```bash
cd backend && npm install && npm start     # API su http://localhost:3000
cd backend && npm run worker               # worker
cd frontend && npm install && npm run dev  # sito su http://localhost:5173
```

## Struttura

| Cartella | Contenuto |
|---|---|
| `blockchain/` | Smart contract (Solidity), test, script di pubblicazione, nodo Hardhat |
| `backend/` | API (Express a livelli) e worker: stesso codice, due punti di avvio |
| `frontend/` | Client web (React, Vite, Tailwind CSS) |
| `scripts/` | Script di servizio (`reset-demo.js`) |
| `docker-compose.yml` | Servizi da avviare |
