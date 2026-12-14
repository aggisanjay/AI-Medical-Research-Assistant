const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  role: { type: String, enum: ['user', 'assistant', 'system'], required: true },
  content: { type: String, required: true },
  responseMode: { type: String, enum: ['standard', 'executive', 'document'], default: 'standard' },
  structuredInput: {
    patientName: String,
    disease: String,
    query: String,
    location: String
  },
  publications: [{
    title: String,
    abstract: String,
    authors: [String],
    year: Number,
    source: String,
    url: String,
    relevanceScore: Number
  }],
  clinicalTrials: [{
    title: String,
    briefTitle: String,
    status: String,
    phase: String,
    eligibility: String,
    location: String,           // Keep for backward compatibility
    locations: [String],        // ← ADD THIS (array of locations)
    contact: String,
    nctId: String,
    url: String
  }],
  metadata: {
    queryExpansion: [String],
    totalRetrieved: Number,
    processingTimeMs: Number
  },
  suggestedQuestions: [String],
  workflowSteps: [{
    agent: String,
    status: { type: String, enum: ['pending', 'running', 'completed', 'failed'], default: 'completed' },
    durationMs: Number,
    metadata: mongoose.Schema.Types.Mixed
  }],
  documentChunks: [{
    documentId:String,chunkId:String,page:Number,ranker:String,
    filename: String,
    score: Number,
    excerpt: String
  }],
  tokenCost: {
    promptTokens: Number,
    completionTokens: Number,
    totalTokens: Number,
    costUSD: Number,
    costFormatted: String,
    model: String,
    provider: String,
    savingsUSD: Number
  },
  timestamp: { type: Date, default: Date.now }
});

const conversationSchema = new mongoose.Schema({
  conversationId: { type: String, required: true, unique: true },
  userId: { type: String, default: 'anonymous' },
  diseaseContext: { type: String, default: '' },
  patientName: { type: String, default: '' },
  locationContext: { type: String, default: '' },
  messages: [messageSchema],
  attachedDocumentIds: { type: [String], default: [] },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

conversationSchema.pre('save', function (next) {
  this.updatedAt = Date.now();
  next();
});

module.exports = mongoose.model('Conversation', conversationSchema);
