use anchor_lang::prelude::*;

#[error_code]
pub enum LootlyError {
    #[msg("Signer is not the configured admin")]
    NotAdmin,
    #[msg("Signer is not the configured resolver")]
    NotResolver,
    #[msg("Market is not open")]
    MarketNotOpen,
    #[msg("Market closing time has passed")]
    MarketClosed,
    #[msg("Market cannot be closed yet")]
    MarketStillOpen,
    #[msg("Market is in the wrong state for this action")]
    BadMarketState,
    #[msg("Market is not finalized")]
    NotFinalized,
    #[msg("Challenge window has not elapsed")]
    ChallengeWindowOpen,
    #[msg("Challenge window has elapsed")]
    ChallengeWindowOver,
    #[msg("Invalid side; use 1 = YES, 2 = NO")]
    InvalidSide,
    #[msg("Invalid outcome; use 1 = YES, 2 = NO, 3 = VOID")]
    InvalidOutcome,
    #[msg("Stake below minimum")]
    StakeTooSmall,
    #[msg("Not enough play credits")]
    InsufficientCredits,
    #[msg("A player may hold only one side per market")]
    OppositeSide,
    #[msg("No free position slot; clear a claimed slot first")]
    NoFreeSlot,
    #[msg("No position in this market")]
    NoPosition,
    #[msg("Already claimed")]
    AlreadyClaimed,
    #[msg("Arithmetic overflow")]
    Overflow,
    #[msg("String too long")]
    StringTooLong,
    #[msg("Tournament is full")]
    TournamentFull,
    #[msg("Already entered")]
    AlreadyEntered,
    #[msg("Not entered in this tournament")]
    NotEntered,
    #[msg("Tournament is not accepting entries")]
    TournamentClosed,
    #[msg("Tournament has not ended")]
    TournamentNotEnded,
    #[msg("Market is not part of this tournament / wrong scoring order")]
    WrongMarket,
    #[msg("All markets already scored for this entry")]
    FullyScored,
    #[msg("Not every entry has been scored yet")]
    ScoringIncomplete,
    #[msg("Rank does not earn a prize")]
    NoPrize,
    #[msg("Too many tournament markets")]
    TooManyMarkets,
    #[msg("Private round is full")]
    RoundFull,
    #[msg("Already committed")]
    AlreadyCommitted,
    #[msg("Commitment does not match reveal")]
    BadReveal,
    #[msg("Reveal period has not started")]
    RevealNotOpen,
    #[msg("Tournament is not in private mode")]
    NotPrivate,
    #[msg("Private round required for private tournaments")]
    MissingPrivateRound,
    #[msg("Rarity weights must sum to 10000 bps")]
    BadWeights,
    #[msg("Invalid pack configuration")]
    BadPack,
    #[msg("Pack is not active")]
    PackInactive,
    #[msg("Card set is full")]
    CardSetFull,
    #[msg("Card set has no common cards")]
    NoCommons,
    #[msg("Pack opening is not awaiting randomness")]
    NotRequested,
    #[msg("Pack opening is not fulfilled")]
    NotFulfilled,
    #[msg("Card slot out of range")]
    BadSlot,
    #[msg("Card already minted")]
    AlreadyMinted,
    #[msg("Asset is not owned by the expected account")]
    WrongAssetOwner,
    #[msg("Account data is malformed")]
    BadAccountData,
    #[msg("Price must be positive")]
    BadPrice,
    #[msg("Seller cannot buy own listing")]
    SelfPurchase,
}
