import type {
  CloudDemoEntryDto,
  CloudDemoStatusResponse,
  CreateCloudDemoEntryInput,
  ListCloudDemoQuery,
  PaginatedCloudDemoEntriesDto,
  UpdateCloudDemoEntryInput,
} from "@portfolio/shared";
import type { MongoConnectionService } from "../../infra/mongodb.service.js";
import { AppError } from "../../middleware/error-handler.js";
import { CloudDemoRepository } from "./cloud-demo.repository.js";

export class CloudDemoService {
  private readonly mongo: MongoConnectionService;
  private readonly repository: CloudDemoRepository;

  constructor(
    mongo: MongoConnectionService,
    repository: CloudDemoRepository = new CloudDemoRepository(),
  ) {
    this.mongo = mongo;
    this.repository = repository;
  }

  public async getStatus(): Promise<CloudDemoStatusResponse> {
    return this.mongo.getStatus();
  }

  public async listEntries(query: ListCloudDemoQuery): Promise<PaginatedCloudDemoEntriesDto> {
    return this.mongo.executeWithDatabase((db) => this.repository.list(db, query));
  }

  public async getEntryById(id: string): Promise<CloudDemoEntryDto> {
    const entry = await this.mongo.executeWithDatabase((db) => this.repository.findById(db, id));
    if (!entry) {
      throw new AppError(404, "NOT_FOUND", "Cloud demo entry not found.");
    }
    return entry;
  }

  public async createEntry(input: CreateCloudDemoEntryInput): Promise<CloudDemoEntryDto> {
    return this.mongo.executeWithDatabase((db) => this.repository.create(db, input));
  }

  public async updateEntry(
    id: string,
    input: UpdateCloudDemoEntryInput,
  ): Promise<CloudDemoEntryDto> {
    const updated = await this.mongo.executeWithDatabase((db) =>
      this.repository.updateById(db, id, input),
    );
    if (!updated) {
      throw new AppError(404, "NOT_FOUND", "Cloud demo entry not found.");
    }
    return updated;
  }

  public async deleteEntry(id: string): Promise<{ id: string }> {
    const deleted = await this.mongo.executeWithDatabase((db) =>
      this.repository.deleteById(db, id),
    );
    if (!deleted) {
      throw new AppError(404, "NOT_FOUND", "Cloud demo entry not found.");
    }
    return { id };
  }
}
