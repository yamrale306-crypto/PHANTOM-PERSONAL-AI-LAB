# Workflow Execution

## Execution Lifecycle

1. **Submit**: User submits a workflow execution request with workflow ID, device serial, and project ID
2. **Validate**: The backend validates project access and device authorization
3. **Execute**: Nodes are executed in order following edges
4. **Record**: Each step's output is recorded in SQLite
5. **Complete**: Execution status is set to `completed`, `failed`, or `cancelled`

## Step Types

### Tool Steps
Tool nodes execute ADB commands through the fixed command builder. Arguments are validated against JSON schemas before execution.

### Condition Steps
Condition nodes evaluate deterministic expressions (equality, inequality, numeric comparison, contains, truthy) against workflow variables. No JavaScript or Python evaluation is performed.

### Loop Steps
Loop nodes iterate a bounded number of times (max 10). Loop index is exposed as a variable.

### Gate Steps
Gate nodes require operator approval before proceeding.

## Persistence

Execution records and step details are stored in SQLite tables:
- `automation_executions`: Execution-level records
- `automation_execution_steps`: Step-level records with tool outputs

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/automation/execute` | POST | Start a workflow execution |
| `/api/automation/cancel` | POST | Cancel a running execution |
| `/api/automation/executions` | GET | List executions with filtering |
| `/api/automation/execution` | GET | Get execution details with steps |

## Security

- All ADB commands use fixed argument arrays (no shell concatenation)
- Tool arguments are validated against JSON schemas
- Device-modifying actions require operator approval
- Project scope is enforced for all executions
