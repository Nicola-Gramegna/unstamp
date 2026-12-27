// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

/// @title UnstampRegistry
/// @notice Registro delle sessioni di firma: accetta registrazioni e revoche
/// solo con le firme valide di tutti i firmatari.
contract UnstampRegistry {
    enum Status {
        None,
        Completed,
        Revoked
    }

    struct Record {
        bytes32 documentHash;
        Status status;
        uint64 completedAt;
        address[] signers;
        uint64 revokedAt;
        bytes32 reasonsHash;
    }

    mapping(bytes32 sessionId => Record) private _records;

    event SessionCompleted(
        bytes32 indexed sessionId,
        bytes32 indexed documentHash,
        address[] signers,
        bytes[] signatures,
        uint256 timestamp
    );

    event SessionRevoked(
        bytes32 indexed sessionId,
        bytes32 indexed documentHash,
        bytes32 reasonsHash,
        address[] signers,
        bytes[] signatures,
        uint256 timestamp
    );

    error NoSigners();
    error EmptyDocumentHash();
    error EmptyReasonsHash();
    error LengthMismatch(uint256 signers, uint256 signatures);
    error AlreadyRegistered(bytes32 sessionId);
    error AlreadyRevoked(bytes32 sessionId);
    error DocumentMismatch(bytes32 expected, bytes32 received);
    error SignersMismatch();
    error DuplicateSigner(address signer);
    error InvalidSignature(uint256 index, address expected, address recovered);

    /// @notice Messaggio che ogni partecipante firma per approvare il documento.
    function signMessageHash(bytes32 sessionId, bytes32 documentHash) public view returns (bytes32) {
        return keccak256(abi.encode("SIGN", sessionId, documentHash, block.chainid, address(this)));
    }

    /// @notice Messaggio che ogni firmatario firma per approvare la revoca.
    function revokeMessageHash(
        bytes32 sessionId,
        bytes32 documentHash,
        bytes32 reasonsHash
    ) public view returns (bytes32) {
        return keccak256(abi.encode("REVOKE", sessionId, documentHash, reasonsHash, block.chainid, address(this)));
    }

    /// @notice Registra una sessione completata se tutte le firme sono valide.
    function register(
        bytes32 sessionId,
        bytes32 documentHash,
        address[] calldata signers,
        bytes[] calldata signatures
    ) external {
        _checkInputs(documentHash, signers, signatures);

        if (_records[sessionId].status != Status.None) revert AlreadyRegistered(sessionId);

        _verifySignatures(signMessageHash(sessionId, documentHash), signers, signatures);

        Record storage record = _records[sessionId];
        record.documentHash = documentHash;
        record.status = Status.Completed;
        record.completedAt = uint64(block.timestamp);
        record.signers = signers;

        emit SessionCompleted(sessionId, documentHash, signers, signatures, block.timestamp);
    }

    /// @notice Revoca una sessione con le firme di tutti i firmatari.
    function revoke(
        bytes32 sessionId,
        bytes32 documentHash,
        bytes32 reasonsHash,
        address[] calldata signers,
        bytes[] calldata signatures
    ) external {
        _checkInputs(documentHash, signers, signatures);
        if (reasonsHash == bytes32(0)) revert EmptyReasonsHash();

        Record storage record = _records[sessionId];

        if (record.status == Status.Revoked) revert AlreadyRevoked(sessionId);

        if (record.status == Status.Completed) {
            if (record.documentHash != documentHash) revert DocumentMismatch(record.documentHash, documentHash);
            if (record.signers.length != signers.length) revert SignersMismatch();
            for (uint256 i = 0; i < signers.length; i++) {
                if (record.signers[i] != signers[i]) revert SignersMismatch();
            }
        }

        _verifySignatures(revokeMessageHash(sessionId, documentHash, reasonsHash), signers, signatures);

        record.documentHash = documentHash;
        record.signers = signers;
        record.status = Status.Revoked;
        record.revokedAt = uint64(block.timestamp);
        record.reasonsHash = reasonsHash;

        emit SessionRevoked(sessionId, documentHash, reasonsHash, signers, signatures, block.timestamp);
    }

    function getRecord(
        bytes32 sessionId
    ) external view returns (bytes32 documentHash, Status status, uint64 completedAt, address[] memory signers) {
        Record storage record = _records[sessionId];
        return (record.documentHash, record.status, record.completedAt, record.signers);
    }

    function getRevocation(bytes32 sessionId) external view returns (uint64 revokedAt, bytes32 reasonsHash) {
        Record storage record = _records[sessionId];
        return (record.revokedAt, record.reasonsHash);
    }

    function _checkInputs(
        bytes32 documentHash,
        address[] calldata signers,
        bytes[] calldata signatures
    ) private pure {
        if (signers.length == 0) revert NoSigners();
        if (documentHash == bytes32(0)) revert EmptyDocumentHash();
        if (signers.length != signatures.length) {
            revert LengthMismatch(signers.length, signatures.length);
        }
    }

    function _verifySignatures(
        bytes32 messageHash,
        address[] calldata signers,
        bytes[] calldata signatures
    ) private pure {
        // Stesso prefisso EIP-191 che aggiunge il wallet.
        bytes32 digest = MessageHashUtils.toEthSignedMessageHash(messageHash);

        for (uint256 i = 0; i < signers.length; i++) {
            for (uint256 j = 0; j < i; j++) {
                if (signers[j] == signers[i]) revert DuplicateSigner(signers[i]);
            }

            address recovered = ECDSA.recover(digest, signatures[i]);
            if (recovered != signers[i]) revert InvalidSignature(i, signers[i], recovered);
        }
    }
}
