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
        Completed
    }

    struct Record {
        bytes32 documentHash;
        Status status;
        uint64 completedAt;
        address[] signers;
    }

    mapping(bytes32 sessionId => Record) private _records;

    event SessionCompleted(
        bytes32 indexed sessionId,
        bytes32 indexed documentHash,
        address[] signers,
        bytes[] signatures,
        uint256 timestamp
    );

    error NoSigners();
    error EmptyDocumentHash();
    error LengthMismatch(uint256 signers, uint256 signatures);
    error AlreadyRegistered(bytes32 sessionId);
    error DuplicateSigner(address signer);
    error InvalidSignature(uint256 index, address expected, address recovered);

    /// @notice Messaggio che ogni partecipante firma per approvare il documento.
    function signMessageHash(bytes32 sessionId, bytes32 documentHash) public view returns (bytes32) {
        return keccak256(abi.encode("SIGN", sessionId, documentHash, block.chainid, address(this)));
    }

    /// @notice Registra una sessione completata se tutte le firme sono valide.
    function register(
        bytes32 sessionId,
        bytes32 documentHash,
        address[] calldata signers,
        bytes[] calldata signatures
    ) external {
        if (signers.length == 0) revert NoSigners();
        if (documentHash == bytes32(0)) revert EmptyDocumentHash();
        if (signers.length != signatures.length) {
            revert LengthMismatch(signers.length, signatures.length);
        }

        if (_records[sessionId].status != Status.None) revert AlreadyRegistered(sessionId);

        bytes32 digest = MessageHashUtils.toEthSignedMessageHash(signMessageHash(sessionId, documentHash));

        for (uint256 i = 0; i < signers.length; i++) {
            for (uint256 j = 0; j < i; j++) {
                if (signers[j] == signers[i]) revert DuplicateSigner(signers[i]);
            }

            address recovered = ECDSA.recover(digest, signatures[i]);
            if (recovered != signers[i]) revert InvalidSignature(i, signers[i], recovered);
        }

        _records[sessionId] = Record({
            documentHash: documentHash,
            status: Status.Completed,
            completedAt: uint64(block.timestamp),
            signers: signers
        });

        emit SessionCompleted(sessionId, documentHash, signers, signatures, block.timestamp);
    }

    function getRecord(
        bytes32 sessionId
    ) external view returns (bytes32 documentHash, Status status, uint64 completedAt, address[] memory signers) {
        Record storage record = _records[sessionId];
        return (record.documentHash, record.status, record.completedAt, record.signers);
    }
}
