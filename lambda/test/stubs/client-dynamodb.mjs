// SDK falso: todos los envíos van a globalThis.__fakeDynamo (ver ../fakeDynamo.mjs).
import { fakeSdkExports } from "../fakeDynamo.mjs";
const ex = fakeSdkExports({ send: (cmd) => globalThis.__fakeDynamo.send(cmd) });
export const { DynamoDBClient, GetItemCommand, PutItemCommand, UpdateItemCommand, DeleteItemCommand, ScanCommand, QueryCommand } = ex;
