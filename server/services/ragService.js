const { v4: uuidv4 } = require('uuid');
const Document = require('../models/Document');
const DocumentChunk = require('../models/DocumentChunk');
const documentParserService = require('./documentParserService');
const chunkingService = require('./chunkingService');
const embeddingService = require('./embeddingService');

const DEFAULT_TOP_K = 5;
const search = require('./search');
const { terms } = require('./evidence');

class RagService {
  async ingestFile(file, userId) {
    const documentId = uuidv4();
    const doc = new Document({
      documentId,
      userId,
      filename: file.originalname,
      mimeType: file.mimetype,
      fileSize: file.size,
      status: 'processing',
      embeddingModel: embeddingService.modelName,
      embeddingDimensions: embeddingService.dimensions
    });
    await doc.save();

    try {
      const pages=[];
      if (file.mimetype==='application/pdf' && documentParserService.validate(file).valid) {
        doc.original=file.buffer;
        try {
          await require('pdf-parse')(file.buffer,{pagerender:async page=>{
            const content=await page.getTextContent();
            const text=content.items.map(item=>item.str).join(' ').trim();
            pages.push({text,page:page.pageNumber});
            return text;
          }});
        } catch { pages.length=0; }
      }
      if(!pages.some(p=>p.text))pages.push({text:await documentParserService.parse(file)});
      const blocks=pages.flatMap(p=>chunkingService.chunk(p.text).map(text=>({text,page:p.page})));
      const chunks=blocks.map(b=>b.text);

      if (chunks.length === 0) {
        throw new Error('No content could be extracted from document');
      }

      const embeddings = [];
      for(let i=0;i<chunks.length;i+=32)embeddings.push(...await embeddingService.embedBatch(chunks.slice(i,i+32)));
      const chunkDocs = chunks.map((chunkText, index) => ({
        chunkId: uuidv4(),
        documentId,
        userId,
        index,
        text: chunkText, page: blocks[index].page, terms: [...new Set(terms(chunkText))],
        tokenEstimate: chunkingService.estimateTokens(chunkText),
        embedding: embeddings[index]
      }));

      await DocumentChunk.insertMany(chunkDocs);

      doc.status = 'ready';
      doc.chunkCount = chunks.length;
      doc.charCount = pages.reduce((n,p)=>n+p.text.length,0);
      await doc.save();

      return doc;
    } catch (error) {
      doc.status = 'failed';
      doc.errorMessage = error.message;
      await doc.save();
      throw error;
    }
  }

  async listDocuments(userId) {
    return Document.find({ userId }).sort({ createdAt: -1 }).limit(50);
  }

  async getDocument(documentId, userId) {
    return Document.findOne({ documentId, userId });
  }

  async deleteDocument(documentId, userId) {
    const result = await Document.deleteOne({ documentId, userId });
    if (result.deletedCount === 0) return false;
    await DocumentChunk.deleteMany({ documentId, userId });
    return true;
  }

  /**
   * Fuse keyword and vector candidates, then rerank the shortlist.
   * Scoped to userId + documentIds. Returns ranked chunks with scores.
   */
  async retrieve(query, userId, documentIds, topK = DEFAULT_TOP_K) {
    if (!documentIds?.length || !query?.trim()) {
      return [];
    }

    const readyDocs = await Document.find({
      userId,
      documentId: { $in: documentIds },
      status: 'ready'
    });

    if (readyDocs.length === 0) return [];

    return search(query,userId,readyDocs,Math.min(50,Math.max(1,topK)));
  }
}
module.exports = new RagService();
