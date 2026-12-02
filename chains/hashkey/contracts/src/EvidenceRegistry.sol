// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title EvidenceRegistry — write-once log of payment decision evidence hashes
/// @notice The evidence itself (invoice PDF, contract, payment request, policy, verdict) stays off-chain.
///         Only its hash and a few identifiers go here, so anyone holding the off-chain record can check
///         that it was not changed after the decision.
///
///         - Only registrars can write. The owner (company admin) adds or removes registrars.
///         - An evidence id can be written once. There is no update and no delete.
///         - `paymentRef` uses the same encoding as AgentVault: keccak256 of the payment id string.
///           One payment can have several evidence records (decision, incident report, recovery, ...).
/// @dev    No proxy, no upgrade.
contract EvidenceRegistry {
    struct Evidence {
        bytes32 hash;
        bytes32 paymentRef;
        address registrar;
        uint64 registeredAt;
        string kind;
    }

    address public immutable owner;
    mapping(address => bool) public isRegistrar;
    uint256 public count;

    mapping(bytes32 => Evidence) private records;
    mapping(bytes32 => bytes32[]) private byPayment;

    event RegistrarSet(address indexed registrar, bool allowed);
    event EvidenceRegistered(
        bytes32 indexed evidenceId, bytes32 indexed paymentRef, address indexed registrar, bytes32 hash, string kind
    );

    error NotOwner();
    error NotRegistrar();
    error BadParams();
    error AlreadyRegistered(bytes32 evidenceId);
    error UnknownEvidence(bytes32 evidenceId);

    constructor(address owner_, address[] memory registrars) {
        if (owner_ == address(0)) revert BadParams();
        owner = owner_;
        for (uint256 i = 0; i < registrars.length; i++) {
            _setRegistrar(registrars[i], true);
        }
    }

    function setRegistrar(address registrar, bool allowed) external {
        if (msg.sender != owner) revert NotOwner();
        _setRegistrar(registrar, allowed);
    }

    /// @notice Record one piece of evidence. Reverts if the id was used before.
    function register(bytes32 evidenceId, bytes32 hash, bytes32 paymentRef, string calldata kind) external {
        if (!isRegistrar[msg.sender]) revert NotRegistrar();
        if (evidenceId == bytes32(0) || hash == bytes32(0) || bytes(kind).length > 64) revert BadParams();
        if (records[evidenceId].registeredAt != 0) revert AlreadyRegistered(evidenceId);
        records[evidenceId] = Evidence({
            hash: hash,
            paymentRef: paymentRef,
            registrar: msg.sender,
            registeredAt: uint64(block.timestamp),
            kind: kind
        });
        if (paymentRef != bytes32(0)) byPayment[paymentRef].push(evidenceId);
        count += 1;
        emit EvidenceRegistered(evidenceId, paymentRef, msg.sender, hash, kind);
    }

    // ---------------- views ----------------

    function get(bytes32 evidenceId) external view returns (Evidence memory e) {
        e = records[evidenceId];
        if (e.registeredAt == 0) revert UnknownEvidence(evidenceId);
    }

    function exists(bytes32 evidenceId) external view returns (bool) {
        return records[evidenceId].registeredAt != 0;
    }

    /// @notice True only if the id is registered and the stored hash equals `hash`.
    function verify(bytes32 evidenceId, bytes32 hash) external view returns (bool) {
        Evidence storage e = records[evidenceId];
        return e.registeredAt != 0 && e.hash == hash;
    }

    function evidenceOf(bytes32 paymentRef) external view returns (bytes32[] memory) {
        return byPayment[paymentRef];
    }

    // ---------------- internal ----------------

    function _setRegistrar(address registrar, bool allowed) private {
        if (registrar == address(0)) revert BadParams();
        isRegistrar[registrar] = allowed;
        emit RegistrarSet(registrar, allowed);
    }
}
