#ifndef QUEUE_SCHEDULER_H
#define QUEUE_SCHEDULER_H

#include "scheduler.h"

class QueueScheduler : public Scheduler {
private:
    int quantum;

public:
    QueueScheduler(int last_inst, const std::vector<Process>& procs, int q = 1);
    void execute() override;
    std::string get_name() const override;
};

#endif
