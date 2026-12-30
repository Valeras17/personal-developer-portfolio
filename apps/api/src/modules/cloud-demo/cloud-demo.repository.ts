import { ObjectId, type Document, type Filter } from "mongodb";
import type {
  CloudDemoEntryDto,
  CreateCloudDemoEntryInput,
  ListCloudDemoQuery,
  PaginatedCloudDemoEntriesDto,
  UpdateCloudDemoEntryInput,
} from "@portfolio/shared";
import type { MongoDbLike } from "../../infra/mongodb.service.js";
import { AppError } from "../../middleware/error-handler.js";

export const CLOUD_DEMO_COLLECTION_NAME = "portfolio_cloud_demo_entries" as const;

export interface CloudDemoDocument extends Document {
  _id: ObjectId;
  title: string;
  category: string;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

const ENTRY_PROJECTION = {
  _id: 1,
  title: 1,
  category: 1,
  notes: 1,
  createdAt: 1,
  updatedAt: 1,
} as const;

const OBJECT_ID_HEX_REGEX = /^[0-9a-fA-F]{24}$/;

export function parseObjectId(id: string): ObjectId {
  if (!OBJECT_ID_HEX_REGEX.test(id) || !ObjectId.isValid(id)) {
    throw new AppError(400, "INVALID_ID", "Invalid cloud demo entry ID.");
  }
  return new ObjectId(id);
}

function toDto(doc: CloudDemoDocument): CloudDemoEntryDto {
  return {
    id: doc._id.toHexString(),
    title: doc.title,
    category: doc.category,
    notes: doc.notes,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt),
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : String(doc.updatedAt),
  };
}

export class CloudDemoRepository {
  public async create(
    db: MongoDbLike,
    input: CreateCloudDemoEntryInput,
  ): Promise<CloudDemoEntryDto> {
    const collection = db.collection<CloudDemoDocument>(CLOUD_DEMO_COLLECTION_NAME);
    const now = new Date();
    const doc: CloudDemoDocument = {
      _id: new ObjectId(),
      title: input.title,
      category: input.category,
      notes: input.notes,
      createdAt: now,
      updatedAt: now,
    };

    await collection.insertOne(doc);
    return toDto(doc);
  }

  public async list(
    db: MongoDbLike,
    query: ListCloudDemoQuery,
  ): Promise<PaginatedCloudDemoEntriesDto> {
    const collection = db.collection<CloudDemoDocument>(CLOUD_DEMO_COLLECTION_NAME);
    const filter: Filter<CloudDemoDocument> = query.category
      ? { category: { $eq: query.category } }
      : {};
    const skip = (query.page - 1) * query.limit;

    const [docs, total] = await Promise.all([
      collection
        .find(filter, { projection: ENTRY_PROJECTION })
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(query.limit)
        .toArray(),
      collection.countDocuments(filter),
    ]);

    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);

    return {
      entries: docs.map((doc) => toDto(doc)),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
      },
    };
  }

  public async findById(db: MongoDbLike, id: string): Promise<CloudDemoEntryDto | null> {
    const objectId = parseObjectId(id);
    const collection = db.collection<CloudDemoDocument>(CLOUD_DEMO_COLLECTION_NAME);
    const doc = await collection.findOne({ _id: objectId }, { projection: ENTRY_PROJECTION });
    return doc ? toDto(doc) : null;
  }

  public async updateById(
    db: MongoDbLike,
    id: string,
    input: UpdateCloudDemoEntryInput,
  ): Promise<CloudDemoEntryDto | null> {
    const objectId = parseObjectId(id);
    const collection = db.collection<CloudDemoDocument>(CLOUD_DEMO_COLLECTION_NAME);

    const updates: Partial<Pick<CloudDemoDocument, "title" | "category" | "notes" | "updatedAt">> =
      {
        updatedAt: new Date(),
      };
    if (input.title !== undefined) {
      updates.title = input.title;
    }
    if (input.category !== undefined) {
      updates.category = input.category;
    }
    if (input.notes !== undefined) {
      updates.notes = input.notes;
    }

    const updated = await collection.findOneAndUpdate(
      { _id: objectId },
      { $set: updates },
      { returnDocument: "after", projection: ENTRY_PROJECTION },
    );

    return updated ? toDto(updated) : null;
  }

  public async deleteById(db: MongoDbLike, id: string): Promise<boolean> {
    const objectId = parseObjectId(id);
    const collection = db.collection<CloudDemoDocument>(CLOUD_DEMO_COLLECTION_NAME);
    const result = await collection.deleteOne({ _id: objectId });
    return result.deletedCount === 1;
  }
}
