// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
}

/// @title AgentVault — a company treasury that its payment agent can spend only inside an on-chain mandate
/// @notice The company admin (a MetaMask wallet) owns the funds. The payment agent holds a separate server key
///         and gets a mandate: allowed counterparties, per-payment limit, daily cap, total cap, expiry.
///         Every spend is checked here, at transfer time, so a stolen agent key cannot move more than the
///         mandate allows, even if the thief skips the agent software and calls the contract directly.
///
///         Tripwire: an honest agent checks `check()` before it sends anything, so it never sends an
///         out-of-mandate request. An out-of-mandate request from the agent key is therefore treated as a sign
///         that the key is compromised: nothing moves, the mandate is frozen in the same transaction, and the
///         attempt is recorded as an on-chain event. Only the admin can unfreeze, revoke or rotate the key.
///
///         Two ways to pay:
///         - `pay`: the vault transfers straight to the counterparty (on-chain settlement).
///         - `fundAgent`: for HSP, which needs the payer's own signature. The vault sends exactly one approved
///           amount to the agent key, the agent signs that one HSP payment, then `confirmHsp` records the
///           HSP payment id. Only one funding can be open at a time, so the agent key never holds more than
///           one payment's worth.
///         - `authorizeExternal`: for a payment that settles on another chain (HSP on Sepolia). Same checks,
///           same tripwire and the same one-open-at-a-time rule, but no token leaves this vault: the vault is the
///           spending authority and the evidence log, and `confirmHsp` closes it with the HSP payment id.
/// @dev    Amounts are token base units. Times are block.timestamp. No proxy, no upgrade.
contract AgentVault {
    enum Status {
        None,
        Active,
        Frozen,
        Revoked
    }

    struct Mandate {
        address agent;
        uint128 maxPerPayment;
        uint128 dailyCap;
        uint128 totalCap;
        uint128 spent;
        uint128 spentToday;
        uint64 dayStart;
        uint64 expiresAt;
        uint32 payments;
        uint32 blocked;
        Status status;
    }

    struct Funding {
        uint64 mandateId;
        address payee;
        uint128 amount;
        bool confirmed;
    }

    // reason bits (several can be set at once)
    uint16 public constant R_NOT_ACTIVE = 1; // no mandate, frozen or revoked
    uint16 public constant R_EXPIRED = 2;
    uint16 public constant R_PAYEE_NOT_ALLOWED = 4;
    uint16 public constant R_OVER_PER_PAYMENT = 8;
    uint16 public constant R_OVER_DAILY_CAP = 16;
    uint16 public constant R_OVER_TOTAL_CAP = 32;
    uint16 public constant R_DUPLICATE_REF = 64;
    uint16 public constant R_FUNDING_OPEN = 128;
    uint16 public constant R_LOW_BALANCE = 256;
    /// these reasons mean the key asked for something an honest agent never asks for → freeze
    uint16 public constant TRIPWIRE = R_PAYEE_NOT_ALLOWED | R_OVER_PER_PAYMENT | R_OVER_DAILY_CAP | R_OVER_TOTAL_CAP | R_FUNDING_OPEN;

    address public immutable owner;
    address public immutable token;
    /// may freeze only (e.g. a monitoring service). 0 = none
    address public guardian;
    string public companyName;

    uint64 public currentMandate;
    mapping(uint64 => Mandate) private mandates;
    mapping(address => bool) public allowedPayee;
    mapping(address => string) public payeeLabel;
    /// payment reference (keccak256 of the agent's payment id) → used
    mapping(bytes32 => bool) public refUsed;
    mapping(bytes32 => Funding) public fundings;
    bytes32 public openFunding;

    event PayeeSet(address indexed payee, bool allowed, string label);
    event GuardianSet(address indexed guardian);
    event MandateGranted(
        uint64 indexed mandateId, address indexed agent, uint128 maxPerPayment, uint128 dailyCap, uint128 totalCap, uint64 expiresAt
    );
    event MandateFrozen(uint64 indexed mandateId, address indexed by, string reason);
    event MandateUnfrozen(uint64 indexed mandateId);
    event MandateRevoked(uint64 indexed mandateId, address indexed by);
    event Paid(uint64 indexed mandateId, address indexed agent, address indexed payee, uint128 amount, bytes32 ref, uint128 spentAfter);
    event AgentFunded(uint64 indexed mandateId, address indexed agent, address indexed payee, uint128 amount, bytes32 ref);
    event ExternalAuthorized(
        uint64 indexed mandateId, address indexed agent, address indexed payee, uint128 amount, bytes32 ref, uint64 settleChainId
    );
    event HspConfirmed(uint64 indexed mandateId, bytes32 indexed ref, string hspPaymentId, bytes32 payTxHash);
    /// evidence of a refused request from the agent key. frozen = this request tripped the wire
    event Blocked(uint64 indexed mandateId, address indexed agent, address indexed payee, uint128 amount, bytes32 ref, uint16 reasons, bool frozen);
    event Withdrawn(address indexed to, uint256 amount);

    error NotOwner();
    error NotOwnerOrGuardian();
    error NotAgent();
    error BadParams();
    error NoMandate();
    error NotFrozen();
    error UnknownFunding();
    error TransferFailed();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(address owner_, address token_, string memory companyName_) {
        if (owner_ == address(0) || token_ == address(0)) revert BadParams();
        owner = owner_;
        token = token_;
        companyName = companyName_;
    }

    // ---------------- admin (MetaMask) ----------------

    function setPayee(address payee, bool allowed, string calldata label) external onlyOwner {
        if (payee == address(0)) revert BadParams();
        allowedPayee[payee] = allowed;
        payeeLabel[payee] = label;
        emit PayeeSet(payee, allowed, label);
    }

    function setGuardian(address g) external onlyOwner {
        guardian = g;
        emit GuardianSet(g);
    }

    /// @notice Give `agent` a new mandate. Any previous mandate is revoked in the same call (key rotation).
    function grant(address agent, uint128 maxPerPayment, uint128 dailyCap, uint128 totalCap, uint64 expiresAt)
        external
        onlyOwner
        returns (uint64 id)
    {
        if (agent == address(0) || agent == owner) revert BadParams();
        if (maxPerPayment == 0 || dailyCap < maxPerPayment || totalCap < dailyCap || expiresAt <= block.timestamp) {
            revert BadParams();
        }
        uint64 prev = currentMandate;
        if (prev != 0 && mandates[prev].status != Status.Revoked) {
            mandates[prev].status = Status.Revoked;
            emit MandateRevoked(prev, msg.sender);
        }
        id = prev + 1;
        currentMandate = id;
        mandates[id] = Mandate({
            agent: agent,
            maxPerPayment: maxPerPayment,
            dailyCap: dailyCap,
            totalCap: totalCap,
            spent: 0,
            spentToday: 0,
            dayStart: uint64(block.timestamp),
            expiresAt: expiresAt,
            payments: 0,
            blocked: 0,
            status: Status.Active
        });
        emit MandateGranted(id, agent, maxPerPayment, dailyCap, totalCap, expiresAt);
    }

    /// @notice Stop the current mandate now (admin or guardian). Reversible by the admin with `unfreeze`.
    function freeze(string calldata reason) external {
        if (msg.sender != owner && (guardian == address(0) || msg.sender != guardian)) revert NotOwnerOrGuardian();
        Mandate storage m = _current();
        if (m.status == Status.Active) {
            m.status = Status.Frozen;
            emit MandateFrozen(currentMandate, msg.sender, reason);
        }
    }

    function unfreeze() external onlyOwner {
        Mandate storage m = _current();
        if (m.status != Status.Frozen) revert NotFrozen();
        m.status = Status.Active;
        emit MandateUnfrozen(currentMandate);
    }

    /// @notice End the current mandate for good. The agent key can never spend again.
    function revoke() external onlyOwner {
        Mandate storage m = _current();
        if (m.status != Status.Revoked) {
            m.status = Status.Revoked;
            emit MandateRevoked(currentMandate, msg.sender);
        }
    }

    function withdraw(address to, uint256 amount) external onlyOwner {
        _transfer(to, amount);
        emit Withdrawn(to, amount);
    }

    // ---------------- agent ----------------

    /// @notice What would happen if the agent asked for this now. The honest agent calls this before sending.
    function check(address payee, uint128 amount, bytes32 ref) public view returns (uint16 reasons) {
        uint64 id = currentMandate;
        if (id == 0) return R_NOT_ACTIVE;
        Mandate storage m = mandates[id];
        if (m.status != Status.Active) reasons |= R_NOT_ACTIVE;
        if (block.timestamp >= m.expiresAt) reasons |= R_EXPIRED;
        if (!allowedPayee[payee]) reasons |= R_PAYEE_NOT_ALLOWED;
        if (amount == 0 || amount > m.maxPerPayment) reasons |= R_OVER_PER_PAYMENT;
        uint128 today = block.timestamp >= uint256(m.dayStart) + 1 days ? 0 : m.spentToday;
        if (uint256(today) + amount > m.dailyCap) reasons |= R_OVER_DAILY_CAP;
        if (uint256(m.spent) + amount > m.totalCap) reasons |= R_OVER_TOTAL_CAP;
        if (refUsed[ref]) reasons |= R_DUPLICATE_REF;
        if (IERC20Min(token).balanceOf(address(this)) < amount) reasons |= R_LOW_BALANCE;
    }

    /// @notice Pay a counterparty straight from the vault. Returns false (and records why) if refused.
    function pay(address payee, uint128 amount, bytes32 ref) external returns (bool) {
        if (!_spend(payee, amount, ref, false)) return false;
        _transfer(payee, amount);
        Mandate storage m = mandates[currentMandate];
        emit Paid(currentMandate, msg.sender, payee, amount, ref, m.spent);
        return true;
    }

    /// @notice Move exactly one approved amount to the agent key so it can sign one HSP payment to `payee`.
    function fundAgent(address payee, uint128 amount, bytes32 ref) external returns (bool) {
        if (!_spend(payee, amount, ref, true)) return false;
        fundings[ref] = Funding({mandateId: currentMandate, payee: payee, amount: amount, confirmed: false});
        openFunding = ref;
        _transfer(msg.sender, amount);
        emit AgentFunded(currentMandate, msg.sender, payee, amount, ref);
        return true;
    }

    /// @notice Authorize one payment that settles on another chain (e.g. HSP on Sepolia). Nothing moves here.
    function authorizeExternal(address payee, uint128 amount, bytes32 ref, uint64 settleChainId) external returns (bool) {
        if (!_spend(payee, amount, ref, true)) return false;
        fundings[ref] = Funding({mandateId: currentMandate, payee: payee, amount: amount, confirmed: false});
        openFunding = ref;
        emit ExternalAuthorized(currentMandate, msg.sender, payee, amount, ref, settleChainId);
        return true;
    }

    /// @notice Close the open funding with the HSP payment id and the chain tx that paid the counterparty.
    function confirmHsp(bytes32 ref, string calldata hspPaymentId, bytes32 payTxHash) external {
        Funding storage f = fundings[ref];
        if (f.mandateId == 0 || f.confirmed) revert UnknownFunding();
        if (msg.sender != mandates[f.mandateId].agent) revert NotAgent();
        f.confirmed = true;
        if (openFunding == ref) openFunding = bytes32(0);
        emit HspConfirmed(f.mandateId, ref, hspPaymentId, payTxHash);
    }

    // ---------------- views ----------------

    function getMandate(uint64 id) external view returns (Mandate memory) {
        return mandates[id];
    }

    function balance() external view returns (uint256) {
        return IERC20Min(token).balanceOf(address(this));
    }

    // ---------------- internal ----------------

    function _current() private view returns (Mandate storage m) {
        if (currentMandate == 0) revert NoMandate();
        m = mandates[currentMandate];
    }

    /// checks, then either books the spend (true) or records the refusal and maybe freezes (false)
    function _spend(address payee, uint128 amount, bytes32 ref, bool funding) private returns (bool) {
        uint64 id = currentMandate;
        if (id == 0) revert NoMandate();
        Mandate storage m = mandates[id];
        // only the current agent key can spend; anyone else is just rejected (they must not be able to freeze us)
        if (msg.sender != m.agent) revert NotAgent();
        uint16 reasons = check(payee, amount, ref);
        if (funding && openFunding != bytes32(0)) reasons |= R_FUNDING_OPEN;
        if (reasons != 0) {
            bool trip = m.status == Status.Active && (reasons & TRIPWIRE) != 0;
            if (trip) {
                m.status = Status.Frozen;
                emit MandateFrozen(id, msg.sender, "tripwire");
            }
            m.blocked += 1;
            emit Blocked(id, msg.sender, payee, amount, ref, reasons, trip);
            return false;
        }
        if (block.timestamp >= uint256(m.dayStart) + 1 days) {
            m.dayStart = uint64(block.timestamp);
            m.spentToday = 0;
        }
        m.spentToday += amount;
        m.spent += amount;
        m.payments += 1;
        refUsed[ref] = true;
        return true;
    }

    function _transfer(address to, uint256 amount) private {
        (bool ok, bytes memory ret) = token.call(abi.encodeWithSignature("transfer(address,uint256)", to, amount));
        if (!ok || (ret.length != 0 && !abi.decode(ret, (bool)))) revert TransferFailed();
    }
}
