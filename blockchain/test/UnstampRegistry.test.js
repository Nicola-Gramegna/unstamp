// Test del contratto: registrazione, firme valide e non valide, duplicati, vettore di prova.
import { expect } from "chai";
import { network } from "hardhat";

const { ethers } = await network.create();

function messageHash(action, sessionId, documentHash, chainId, contractAddress) {
  const encoded = ethers.AbiCoder.defaultAbiCoder().encode(
    ["string", "bytes32", "bytes32", "uint256", "address"],
    [action, sessionId, documentHash, chainId, contractAddress],
  );
  return ethers.keccak256(encoded);
}

function signHash(signer, hash) {
  return signer.signMessage(ethers.getBytes(hash));
}

describe("UnstampRegistry", function () {
  let registry;
  let registryAddress;
  let chainId;
  let alice, bob, carol;

  const sessionId = ethers.id("sessione-di-prova-1");
  const documentHash = ethers.sha256(ethers.toUtf8Bytes("contenuto finto del PDF"));

  beforeEach(async function () {
    [, alice, bob, carol] = await ethers.getSigners();
    registry = await ethers.deployContract("UnstampRegistry");
    registryAddress = await registry.getAddress();
    chainId = (await ethers.provider.getNetwork()).chainId;
  });

  function validSignature(signer) {
    return signHash(signer, messageHash("SIGN", sessionId, documentHash, chainId, registryAddress));
  }

  describe("messaggio da firmare", function () {
    it("il contratto e il codice JavaScript calcolano lo stesso hash", async function () {
      const onChain = await registry.signMessageHash(sessionId, documentHash);
      const offChain = messageHash("SIGN", sessionId, documentHash, chainId, registryAddress);
      expect(onChain).to.equal(offChain);
    });

    it("la rete di prova ha chainId 31337", async function () {
      expect(chainId).to.equal(31337n);
    });
  });

  describe("registrazione con firme valide", function () {
    it("registra la sessione ed emette l'evento SessionCompleted", async function () {
      const signers = [alice.address, bob.address];
      const signatures = [await validSignature(alice), await validSignature(bob)];

      await expect(registry.register(sessionId, documentHash, signers, signatures))
        .to.emit(registry, "SessionCompleted")
        .withArgs(sessionId, documentHash, signers, signatures, (timestamp) => timestamp > 0n);
    });

    it("salva impronta, stato, ora e firmatari", async function () {
      const signers = [alice.address, bob.address];
      const signatures = [await validSignature(alice), await validSignature(bob)];
      const tx = await registry.register(sessionId, documentHash, signers, signatures);
      const receipt = await tx.wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);

      const record = await registry.getRecord(sessionId);
      expect(record.documentHash).to.equal(documentHash);
      expect(record.status).to.equal(1n);
      expect(record.completedAt).to.equal(BigInt(block.timestamp));
      expect(record.signers).to.deep.equal(signers);
    });

    it("funziona anche con un solo firmatario", async function () {
      await registry.register(sessionId, documentHash, [alice.address], [await validSignature(alice)]);
      const record = await registry.getRecord(sessionId);
      expect(record.status).to.equal(1n);
    });

    it("chiunque puo' inviare la transazione: contano solo le firme", async function () {
      await registry
        .connect(carol)
        .register(sessionId, documentHash, [alice.address], [await validSignature(alice)]);
      const record = await registry.getRecord(sessionId);
      expect(record.signers).to.deep.equal([alice.address]);
    });

    it("una sessione mai registrata ha stato None e campi vuoti", async function () {
      const record = await registry.getRecord(ethers.id("sessione-inesistente"));
      expect(record.status).to.equal(0n);
      expect(record.documentHash).to.equal(ethers.ZeroHash);
      expect(record.signers).to.deep.equal([]);
    });
  });

  describe("firme sbagliate", function () {
    async function expectBobSignatureRejected(bobSignature) {
      const signers = [alice.address, bob.address];
      const signatures = [await validSignature(alice), bobSignature];
      await expect(registry.register(sessionId, documentHash, signers, signatures))
        .to.be.revertedWithCustomError(registry, "InvalidSignature")
        .withArgs(1n, bob.address, (recovered) => recovered !== bob.address);
    }

    it("rifiuta una firma fatta da un altro account", async function () {
      await expectBobSignatureRejected(await validSignature(carol));
    });

    it("rifiuta una firma per un'altra azione (REVOKE al posto di SIGN)", async function () {
      const hash = messageHash("REVOKE", sessionId, documentHash, chainId, registryAddress);
      await expectBobSignatureRejected(await signHash(bob, hash));
    });

    it("rifiuta una firma per un'altra sessione", async function () {
      const hash = messageHash("SIGN", ethers.id("altra-sessione"), documentHash, chainId, registryAddress);
      await expectBobSignatureRejected(await signHash(bob, hash));
    });

    it("rifiuta una firma per un altro documento", async function () {
      const otherDocument = ethers.sha256(ethers.toUtf8Bytes("un altro PDF"));
      const hash = messageHash("SIGN", sessionId, otherDocument, chainId, registryAddress);
      await expectBobSignatureRejected(await signHash(bob, hash));
    });

    it("rifiuta una firma per un'altra rete (chainId diverso)", async function () {
      const sepoliaChainId = 11155111n;
      const hash = messageHash("SIGN", sessionId, documentHash, sepoliaChainId, registryAddress);
      await expectBobSignatureRejected(await signHash(bob, hash));
    });

    it("rifiuta una firma per un altro contratto", async function () {
      const otherRegistry = await ethers.deployContract("UnstampRegistry");
      const hash = messageHash("SIGN", sessionId, documentHash, chainId, await otherRegistry.getAddress());
      await expectBobSignatureRejected(await signHash(bob, hash));
    });

    it("rifiuta se si firma la stringa esadecimale invece dei 32 byte", async function () {
      const hash = messageHash("SIGN", sessionId, documentHash, chainId, registryAddress);
      await expectBobSignatureRejected(await bob.signMessage(hash));
    });

    it("rifiuta una firma di lunghezza sbagliata", async function () {
      const signers = [alice.address];
      const signatures = ["0x1234"];
      await expect(
        registry.register(sessionId, documentHash, signers, signatures),
      ).to.be.revertedWithCustomError(registry, "ECDSAInvalidSignatureLength");
    });

    it("dopo un rifiuto non resta scritto nulla", async function () {
      const signers = [alice.address, bob.address];
      const signatures = [await validSignature(alice), await validSignature(carol)];
      await expect(registry.register(sessionId, documentHash, signers, signatures)).to.be.revert(ethers);
      const record = await registry.getRecord(sessionId);
      expect(record.status).to.equal(0n);
    });
  });

  describe("duplicati e dati mancanti", function () {
    it("rifiuta la seconda registrazione della stessa sessione", async function () {
      const signers = [alice.address];
      const signatures = [await validSignature(alice)];
      await registry.register(sessionId, documentHash, signers, signatures);

      await expect(registry.register(sessionId, documentHash, signers, signatures))
        .to.be.revertedWithCustomError(registry, "AlreadyRegistered")
        .withArgs(sessionId);
    });

    it("rifiuta lo stesso firmatario ripetuto due volte", async function () {
      const signature = await validSignature(alice);
      await expect(
        registry.register(sessionId, documentHash, [alice.address, alice.address], [signature, signature]),
      )
        .to.be.revertedWithCustomError(registry, "DuplicateSigner")
        .withArgs(alice.address);
    });

    it("rifiuta un elenco di firmatari vuoto", async function () {
      await expect(registry.register(sessionId, documentHash, [], [])).to.be.revertedWithCustomError(
        registry,
        "NoSigners",
      );
    });

    it("rifiuta un'impronta del documento vuota", async function () {
      await expect(
        registry.register(sessionId, ethers.ZeroHash, [alice.address], [await validSignature(alice)]),
      ).to.be.revertedWithCustomError(registry, "EmptyDocumentHash");
    });

    it("rifiuta se firmatari e firme non sono in numero uguale", async function () {
      await expect(
        registry.register(sessionId, documentHash, [alice.address, bob.address], [await validSignature(alice)]),
      )
        .to.be.revertedWithCustomError(registry, "LengthMismatch")
        .withArgs(2n, 1n);
    });
  });
});
