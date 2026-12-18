import mongoose from "mongoose";

const { Schema, model } = mongoose;

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["borrower", "lender", "admin"], required: true },
    // custodial wallet: the platform signs this user's blockchain transactions
    wallet: {
      address: String,
      encryptedKey: String,
    },
    provisionedChain: String,         // chain instance the wallet was funded on
    kyc: {
      verified: { type: Boolean, default: false },
      panMasked: String,
      aadhaarMasked: String,
      verifiedAt: Date,
    },
    lastLoginAt: Date,
  },
  { timestamps: true }
);

userSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    phone: this.phone,
    role: this.role,
    walletAddress: this.wallet?.address || null,
    kycVerified: Boolean(this.kyc?.verified),
    kyc: this.kyc?.verified ? { pan: this.kyc.panMasked, aadhaar: this.kyc.aadhaarMasked } : null,
    createdAt: this.createdAt,
  };
};

export const User = model("User", userSchema);

/** Every AI credit assessment: what was sent to the model and what came back. */
export const Assessment = model(
  "Assessment",
  new Schema(
    {
      user: { type: Schema.Types.ObjectId, ref: "User", index: true, required: true },
      request: { type: Schema.Types.Mixed, required: true },
      result: { type: Schema.Types.Mixed, required: true },
      chainKey: String,
      recordedTx: String,
      recordedAt: Date,
    },
    { timestamps: true }
  )
);

/** Off-chain details of an on-chain loan (personal data never goes on-chain). */
export const LoanMeta = model(
  "LoanMeta",
  new Schema(
    {
      chainKey: { type: String, required: true, index: true },
      loanId: { type: Number, required: true },
      borrower: { type: Schema.Types.ObjectId, ref: "User", required: true },
      purpose: String,
      requestTx: String,
    },
    { timestamps: true }
  ).index({ chainKey: 1, loanId: 1 }, { unique: true })
);

/** Small key/value store (e.g. which chain instance the data belongs to). */
export const Meta = model("Meta", new Schema({ key: { type: String, unique: true }, value: Schema.Types.Mixed }));
