#ifndef LOTTERY_H
#define LOTTERY_H

#include "scheduler.h"

class LotteryScheduler : public Scheduler {
private:
    int quantum;
    unsigned int random_seed;

public:
    LotteryScheduler(int last_inst, const std::vector<Process>& procs, int q = 1, unsigned int seed = 42);
    void execute() override;
    std::string get_name() const override;
};

#endif
