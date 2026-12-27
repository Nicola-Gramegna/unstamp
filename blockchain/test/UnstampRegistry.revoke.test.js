// Test del contratto: revoca con le firme di tutti i firmatari.
import { expect } from "chai";
import { network } from "hardhat";

const { ethers } = await network.create();

function signMessageHash(sessionId, documentHash, chainId, contractAddress) {
  const encoded = ethers.AbiCoder.defaultAbiCoder().encode(
    ["string", "bytes32", "bytes32", "uint256", "address"],
    ["SIGN", sessionId, documentHash, chainId, contractAddress],
  );
  return ethers.keccak256(encoded);
}

function revokeMessageHash(sessionId, documentHash, reasonsHash, chainId, contractAddress) {
  const encoded = ethers.AbiCoder.defaultAbiCoder().encode(
    ["string", "bytes32", "bytes32", "bytes32", "uint256", "address"],
    ["REVOKE", sessionId, documentHash, reasonsHash, chainId, contractAddress],
  );
  return ethers.keccak256(encoded);
}

function signHash(signer, hash) {
  return signer.signMessage(ethers.getBytes(hash));
}

describe("UnstampRegistry: revoca", function () {
  let registry;
  let registryAddress;
  let chainId;
  let alice, bob, carol;

  const sessionId = ethers.id("sessione-da-revocare");
  const documentHash = ethers.sha256(ethers.toUtf8Bytes("contenuto finto del PDF"));
  const reasonsHash = ethers.sha256(ethers.toUtf8Bytes("Motivi di prova"));

  beforeEach(async function () {
    [, alice, bob, carol] = await ethers.getSigners();
    registry = await ethers.deployContract("UnstampRegistry");
    registryAddress = await registry.getAddress();
    chainId = (await ethers.provider.getNetwork()).chainId;
  });

  function approval(signer) {
    return signHash(signer, signMessageHash(sessionId, documentHash, chainId, registryAddress));
  }

  function revocation(signer, changes = {}) {
    const hash = revokeMessageHash(
      changes.sessionId ?? sessionId,
      changes.documentHash ?? documentHash,
      changes.reasonsHash ?? reasonsHash,
      changes.chainId ?? chainId,
      changes.contractAddress ?? registryAddress,
    );
    return signHash(signer, hash);
  }

  async function registerCompleted() {
    await registry.register(sessionId, documentHash, [alice.address, bob.address], [
      await approval(alice),
      await approval(bob),
    ]);
  }

  describe("messaggio da firmare", function () {
    it("il contratto e il codice JavaScript calcolano lo stesso hash di revoca", async function () {
      const onChain = await registry.revokeMessageHash(sessionId, documentHash, reasonsHash);
      expect(onChain).to.equal(revokeMessageHash(sessionId, documentHash, reasonsHash, chainId, registryAddress));
    });

    it("il vettore di prova da' il valore atteso (lo stesso controllato da backend e sito)", function () {
      const hash = revokeMessageHash(
        "0xdd8ee8dd010701c7a0b85554b3602282076364ae5fc021a5fe4fb4f5c2ce1280",
        "0x13af1ea7b00084eecc1f13099114ed2da86ff9bba4a3141e797057231b3eff7e",
        "0x2877255e0de330c6ca3622812792a2c871c8335671603e7ea3959563d1f8abac",
        31337n,
        "0x5FbDB2315678afecb367f032d93F642f64180aa3",
      );
      expect(hash).to.equal("0x850a50598b29f17199b2eb8951a896da7e1bf9bb46b90919c11998f8d786cbdd");
    });

    it("il messaggio di revoca e' diverso da quello di approvazione", async function () {
      expect(await registry.revokeMessageHash(sessionId, documentHash, reasonsHash)).to.not.equal(
        await registry.signMessageHash(sessionId, documentHash),
      );
    });
  });

  describe("revoca di una sessione completata", function () {
    it("cambia lo stato in revocata, salva data e impronta dei motivi ed emette l'evento", async function () {
      await registerCompleted();
      const signers = [alice.address, bob.address];
      const signatures = [await revocation(alice), await revocation(bob)];

      const tx = registry.revoke(sessionId, documentHash, reasonsHash, signers, signatures);
      await expect(tx)
        .to.emit(registry, "SessionRevoked")
        .withArgs(sessionId, documentHash, reasonsHash, signers, signatures, (timestamp) => timestamp > 0n);

      const record = await registry.getRecord(sessionId);
      expect(record.status).to.equal(2n);
      expect(record.documentHash).to.equal(documentHash);
      expect(record.signers).to.deep.equal(signers);
      expect(record.completedAt > 0n).to.equal(true);

      const revocationData = await registry.getRevocation(sessionId);
      expect(revocationData.revokedAt > 0n).to.equal(true);
      expect(revocationData.reasonsHash).to.equal(reasonsHash);
    });

    it("rifiuta se manca la firma di uno dei firmatari registrati", async function () {
      await registerCompleted();
      await expect(
        registry.revoke(sessionId, documentHash, reasonsHash, [alice.address], [await revocation(alice)]),
      ).to.be.revertedWithCustomError(registry, "SignersMismatch");
    });

    it("rifiuta se i firmatari non sono quelli registrati", async function () {
      await registerCompleted();
      await expect(
        registry.revoke(sessionId, documentHash, reasonsHash, [alice.address, carol.address], [
          await revocation(alice),
          await revocation(carol),
        ]),
      ).to.be.revertedWithCustomError(registry, "SignersMismatch");
    });

    it("rifiuta se l'impronta del documento non e' quella registrata", async function () {
      await registerCompleted();
      const otherDocument = ethers.sha256(ethers.toUtf8Bytes("un altro PDF"));
      await expect(
        registry.revoke(sessionId, otherDocument, reasonsHash, [alice.address, bob.address], [
          await revocation(alice, { documentHash: otherDocument }),
          await revocation(bob, { documentHash: otherDocument }),
        ]),
      ).to.be.revertedWithCustomError(registry, "DocumentMismatch");
    });

    it("una sessione non revocata ha i dati di revoca vuoti", async function () {
      await registerCompleted();
      const revocationData = await registry.getRevocation(sessionId);
      expect(revocationData.revokedAt).to.equal(0n);
      expect(revocationData.reasonsHash).to.equal(ethers.ZeroHash);
    });
  });

  describe("revoca di una sessione mai registrata (non avevano firmato tutti)", function () {
    it("crea il record direttamente come revocata", async function () {
      await registry.revoke(sessionId, documentHash, reasonsHash, [alice.address], [await revocation(alice)]);

      const record = await registry.getRecord(sessionId);
      expect(record.status).to.equal(2n);
      expect(record.documentHash).to.equal(documentHash);
      expect(record.signers).to.deep.equal([alice.address]);
      expect(record.completedAt).to.equal(0n);
      expect((await registry.getRevocation(sessionId)).reasonsHash).to.equal(reasonsHash);
    });

    it("dopo la revoca la sessione non si puo' piu' registrare", async function () {
      await registry.revoke(sessionId, documentHash, reasonsHash, [alice.address], [await revocation(alice)]);
      await expect(
        registry.register(sessionId, documentHash, [alice.address], [await approval(alice)]),
      ).to.be.revertedWithCustomError(registry, "AlreadyRegistered");
    });
  });

  describe("firme di revoca sbagliate", function () {
    async function expectBobRejected(bobSignature) {
      await expect(
        registry.revoke(sessionId, documentHash, reasonsHash, [alice.address, bob.address], [
          await revocation(alice),
          bobSignature,
        ]),
      )
        .to.be.revertedWithCustomError(registry, "InvalidSignature")
        .withArgs(1n, bob.address, (recovered) => recovered !== bob.address);
    }

    it("rifiuta una firma di APPROVAZIONE usata come firma di revoca", async function () {
      await expectBobRejected(await approval(bob));
    });

    it("rifiuta una firma fatta da un altro account", async function () {
      await expectBobRejected(await revocation(carol));
    });

    it("rifiuta una firma per altri motivi", async function () {
      const otherReasons = ethers.sha256(ethers.toUtf8Bytes("altri motivi"));
      await expectBobRejected(await revocation(bob, { reasonsHash: otherReasons }));
    });

    it("rifiuta una firma per un'altra sessione, un altro documento, un'altra rete o un altro contratto", async function () {
      await expectBobRejected(await revocation(bob, { sessionId: ethers.id("altra-sessione") }));
      await expectBobRejected(
        await revocation(bob, { documentHash: ethers.sha256(ethers.toUtf8Bytes("altro PDF")) }),
      );
      await expectBobRejected(await revocation(bob, { chainId: 1n }));
      await expectBobRejected(await revocation(bob, { contractAddress: carol.address }));
    });

    it("dopo un rifiuto non resta scritto nulla", async function () {
      await expectBobRejected(await revocation(carol));
      expect((await registry.getRecord(sessionId)).status).to.equal(0n);
    });
  });

  describe("duplicati e dati mancanti", function () {
    it("rifiuta la seconda revoca della stessa sessione", async function () {
      const args = [sessionId, documentHash, reasonsHash, [alice.address], [await revocation(alice)]];
      await registry.revoke(...args);
      await expect(registry.revoke(...args)).to.be.revertedWithCustomError(registry, "AlreadyRevoked");
    });

    it("rifiuta un'impronta dei motivi vuota", async function () {
      await expect(
        registry.revoke(sessionId, documentHash, ethers.ZeroHash, [alice.address], [
          await revocation(alice, { reasonsHash: ethers.ZeroHash }),
        ]),
      ).to.be.revertedWithCustomError(registry, "EmptyReasonsHash");
    });

    it("rifiuta elenco vuoto, firmatario ripetuto, numero di firme diverso", async function () {
      await expect(registry.revoke(sessionId, documentHash, reasonsHash, [], [])).to.be.revertedWithCustomError(
        registry,
        "NoSigners",
      );
      await expect(
        registry.revoke(sessionId, documentHash, reasonsHash, [alice.address, alice.address], [
          await revocation(alice),
          await revocation(alice),
        ]),
      ).to.be.revertedWithCustomError(registry, "DuplicateSigner");
      await expect(
        registry.revoke(sessionId, documentHash, reasonsHash, [alice.address, bob.address], [await revocation(alice)]),
      ).to.be.revertedWithCustomError(registry, "LengthMismatch");
    });
  });
});
